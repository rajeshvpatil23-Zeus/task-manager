// Dev helper: print a session cookie for a user email (for curl-based smoke tests).
import { PrismaClient } from "@prisma/client";
import { signSession } from "../src/server/auth/jwt";
const db = new PrismaClient();
const email = process.argv[2] ?? "aditi@northstar.dev";
db.user.findUniqueOrThrow({ where: { email } }).then(async (u) => {
  console.log(await signSession(u.id));
  await db.$disconnect();
});
