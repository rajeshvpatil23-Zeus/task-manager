/*
 * Set up a real workspace (no demo data): creates the organization and default board columns
 * if they don't exist yet, then a super admin account.
 *   npm run create-admin -- "Your Name" you@company.com "a-strong-password" ["Organization name"]
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_STAGES } from "../src/lib/constants";

const db = new PrismaClient();

async function main() {
  const [name, emailRaw, password, orgName = "My Workspace"] = process.argv.slice(2);
  if (!name || !emailRaw || !password) throw new Error('Usage: npm run create-admin -- "Your Name" you@company.com "password" ["Organization name"]');
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  const email = emailRaw.trim().toLowerCase();
  if (await db.user.findUnique({ where: { email } })) throw new Error(`${email} already exists.`);

  const orgs = await db.organization.findMany({ take: 2 });
  if (orgs.length > 1) throw new Error("More than one organization exists; this script expects one.");
  const org = orgs[0] ?? (await db.organization.create({ data: { name: orgName } }));

  for (const board of ["COMPANIES", "PROJECTS"] as const) {
    if (await db.stage.count({ where: { orgId: org.id, board } })) continue;
    await db.stage.createMany({ data: DEFAULT_STAGES[board].map((n, i) => ({ orgId: org.id, board, name: n, position: i + 1 })) });
  }

  await db.user.create({ data: { orgId: org.id, name, email, role: "ADMIN", passwordHash: await bcrypt.hash(password, 10) } });
  console.log(`Super admin ${email} created in "${org.name}". Sign in at ${process.env.APP_URL ?? "http://localhost:3000"}.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
