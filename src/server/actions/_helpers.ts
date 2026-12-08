import "server-only";
import { ZodError } from "zod";
import { AppError } from "@/server/errors";
import { logger } from "@/lib/logger";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Uniform error handling for server actions: domain + validation errors become messages, the rest is logged. */
export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues.map((i) => i.message).join(" ") };
    // Let Next.js redirects / notFound propagate
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    logger.error("action.failed", { err: e instanceof Error ? e.stack : String(e) });
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

