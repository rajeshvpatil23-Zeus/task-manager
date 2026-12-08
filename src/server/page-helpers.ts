import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "@/server/errors";

/** Map domain NOT_FOUND / FORBIDDEN to a 404 so we never leak existence of records. */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
}
