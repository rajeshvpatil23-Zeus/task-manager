/* Demo data for the two boards. Wipes the database first, so it refuses to run once real (non-demo) users exist. */
import { PrismaClient, type Board } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();
const PASSWORD = "Password123!";
const DEMO_DOMAIN = "@northstar.dev";

const STAGES: Record<Board, string[]> = {
  COMPANIES: ["Qualified", "Meeting set", "Cold", "NDA signed", "Completed"],
  PROJECTS: ["Candidate sourcing", "Project started", "Dataset prepared", "Tasks in progress", "Delivered", "Completed", "Payouts completed"],
};

// Access: Aditi is super admin. Vikram sees both boards, Priya only projects, Arjun only companies, Kavya nothing yet.
const USERS = [
  { key: "aditi", name: "Aditi Sharma", role: "ADMIN", boards: [] },
  { key: "vikram", name: "Vikram Rao", role: "MEMBER", boards: ["COMPANIES", "PROJECTS"] },
  { key: "priya", name: "Priya Nair", role: "MEMBER", boards: ["PROJECTS"] },
  { key: "arjun", name: "Arjun Mehta", role: "MEMBER", boards: ["COMPANIES"] },
  { key: "kavya", name: "Kavya Reddy", role: "MEMBER", boards: [] },
] as const;
type UK = (typeof USERS)[number]["key"];

const COMPANIES: { name: string; stage: number; poc: UK; contact?: string; email?: string; website?: string; notes?: string }[] = [
  { name: "Zenith Fintech", stage: 0, poc: "vikram", contact: "Rahul Verma", email: "rahul@zenith.example.com", website: "zenith.example.com", notes: "Needs 200 hours of Hindi speech data. Budget confirmed for Q1." },
  { name: "Brightpath Analytics", stage: 0, poc: "arjun", contact: "Sana Qureshi", website: "brightpath.example.com", notes: "Interested in a pilot for document labelling." },
  { name: "Orbit Health", stage: 1, poc: "vikram", contact: "Dr. Kiran Rao", email: "kiran@orbithealth.example.com", notes: "Intro call on Thursday. Send capability deck before." },
  { name: "Lumen Robotics", stage: 1, poc: "arjun", contact: "Ishaan Malhotra", website: "lumenrobotics.example.com" },
  { name: "Cascade Retail", stage: 2, poc: "vikram", contact: "Megha Pillai", notes: "No reply after two follow-ups. Retry next quarter." },
  { name: "Northwind Logistics", stage: 2, poc: "aditi", notes: "Budget freeze until April." },
  { name: "Vertex AI Labs", stage: 3, poc: "aditi", contact: "Ananya Sen", email: "ananya@vertexai.example.com", website: "vertexai.example.com", notes: "NDA signed 2 Dec. Scoping evaluation dataset." },
  { name: "Helix Bio", stage: 3, poc: "vikram", contact: "Farhan Ali", notes: "NDA signed. Waiting on sample data." },
  { name: "Quanta Edtech", stage: 4, poc: "arjun", contact: "Pooja Desai", notes: "Converted to a project: Maths reasoning set." },
  { name: "IIT Patna", stage: 4, poc: "aditi", contact: "Prof. Rakesh Sinha", website: "iitp.ac.in", notes: "Internal research collaboration running." },
];

const PROJECTS: {
  name: string;
  company?: string;
  type: "INTERNAL" | "EXTERNAL";
  stage: number;
  poc: UK;
  payout?: string;
  description?: string;
  stagePocs?: [number, UK][];
}[] = [
  { name: "Hindi speech corpus", company: "Zenith Fintech", type: "EXTERNAL", stage: 0, poc: "priya", payout: "₹450 per audio hour · 60 speakers · paid weekly", description: "200 hours of conversational Hindi across 6 dialects for an ASR model.", stagePocs: [[0, "vikram"], [6, "priya"]] },
  { name: "Medical QA evaluation set", company: "Vertex AI Labs", type: "EXTERNAL", stage: 1, poc: "priya", payout: "₹1,200 per verified answer · 25 doctors", description: "3,000 expert-written question/answer pairs with rationales." },
  { name: "Maths reasoning set", company: "Quanta Edtech", type: "EXTERNAL", stage: 2, poc: "vikram", payout: "₹800 per problem · 40 annotators", description: "Step-by-step solutions for Class 9–12 problems, double-reviewed.", stagePocs: [[2, "priya"]] },
  { name: "Invoice extraction pilot", company: "Brightpath Analytics", type: "EXTERNAL", stage: 3, poc: "vikram", payout: "₹12 per document · 15 annotators", description: "Label 20k invoices: vendor, totals, line items." },
  { name: "Code review dataset", company: "Lumen Robotics", type: "EXTERNAL", stage: 3, poc: "priya", payout: "₹2,000 per review session · 12 engineers", description: "Senior engineers review and rate model-written robotics code.", stagePocs: [[3, "vikram"], [6, "aditi"]] },
  { name: "Internal annotation guidelines", type: "INTERNAL", stage: 4, poc: "aditi", description: "Shared guidelines and QA checklist for all labelling projects." },
  { name: "Research summaries", company: "IIT Patna", type: "INTERNAL", stage: 5, poc: "priya", payout: "Stipend ₹15,000/month · 4 interns", description: "Summaries of 400 papers for the internal knowledge base." },
  { name: "Telugu sentiment set", company: "Helix Bio", type: "EXTERNAL", stage: 6, poc: "vikram", payout: "₹6 per label · 30 annotators · all paid 28 Nov", description: "Sentiment labels for 50k Telugu social posts." },
];

async function main() {
  const real = await db.user.count({ where: { NOT: { email: { endsWith: DEMO_DOMAIN } } } });
  if (real > 0 && !process.argv.includes("--force")) {
    throw new Error(`Refusing to seed: the database has ${real} non-demo user(s) and seeding deletes everything. Run with --force if you really mean it.`);
  }

  console.log("Resetting data…");
  await db.activity.deleteMany();
  await db.projectStagePoc.deleteMany();
  await db.project.deleteMany();
  await db.company.deleteMany();
  await db.stage.deleteMany();
  await db.boardAccess.deleteMany();
  await db.user.deleteMany();
  await db.organization.deleteMany();

  const org = await db.organization.create({ data: { name: "Northstar Data" } });
  const hash = await bcrypt.hash(PASSWORD, 10);
  const users = {} as Record<UK, string>;
  for (const u of USERS) {
    const created = await db.user.create({
      data: {
        orgId: org.id,
        name: u.name,
        email: `${u.key}${DEMO_DOMAIN}`,
        role: u.role,
        passwordHash: hash,
        boardAccess: { create: u.boards.map((board) => ({ board })) },
      },
    });
    users[u.key] = created.id;
  }

  const stages = {} as Record<Board, string[]>;
  for (const board of ["COMPANIES", "PROJECTS"] as const) {
    stages[board] = [];
    for (const [i, name] of STAGES[board].entries()) {
      stages[board].push((await db.stage.create({ data: { orgId: org.id, board, name, position: i + 1 } })).id);
    }
  }

  for (const [i, c] of COMPANIES.entries()) {
    const stageId = stages.COMPANIES[c.stage]!;
    const company = await db.company.create({
      data: {
        orgId: org.id,
        name: c.name,
        stageId,
        position: i + 1,
        pocId: users[c.poc],
        createdById: users[c.poc],
        contactName: c.contact ?? null,
        contactEmail: c.email ?? null,
        website: c.website ?? null,
        notes: c.notes ?? null,
      },
    });
    await db.activity.create({ data: { orgId: org.id, companyId: company.id, actorId: users[c.poc], message: `added this company in ${STAGES.COMPANIES[c.stage]}` } });
  }

  for (const [i, p] of PROJECTS.entries()) {
    const project = await db.project.create({
      data: {
        orgId: org.id,
        name: p.name,
        companyName: p.company ?? null,
        type: p.type,
        payoutDetails: p.payout ?? null,
        description: p.description ?? null,
        stageId: stages.PROJECTS[p.stage]!,
        position: i + 1,
        pocId: users[p.poc],
        createdById: users[p.poc],
        stagePocs: { create: (p.stagePocs ?? []).map(([s, u]) => ({ stageId: stages.PROJECTS[s]!, userId: users[u] })) },
      },
    });
    await db.activity.create({ data: { orgId: org.id, projectId: project.id, actorId: users[p.poc], message: `added this project in ${STAGES.PROJECTS[0]}` } });
    if (p.stage > 0)
      await db.activity.create({ data: { orgId: org.id, projectId: project.id, actorId: users[p.poc], message: `moved this from ${STAGES.PROJECTS[0]} to ${STAGES.PROJECTS[p.stage]}` } });
  }

  console.log(`Seeded: ${USERS.length} users, ${COMPANIES.length} companies, ${PROJECTS.length} projects.`);
  console.log(`Sign in as aditi${DEMO_DOMAIN} (super admin), vikram${DEMO_DOMAIN}, priya${DEMO_DOMAIN}, arjun${DEMO_DOMAIN} or kavya${DEMO_DOMAIN}. Password: ${PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
