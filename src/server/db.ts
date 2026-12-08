import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function create() {
  // DB_LOG_QUERIES=1 prints every query (to count database round trips per request)
  if (process.env.DB_LOG_QUERIES) {
    const c = new PrismaClient({ log: [{ emit: "event", level: "query" }, "warn", "error"] });
    c.$on("query", (e) => console.log(`[db] ${e.query.replace(/\s+/g, " ").slice(0, 110)}`));
    return c;
  }
  return new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });
}

export const db = globalForPrisma.prisma ?? create();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
