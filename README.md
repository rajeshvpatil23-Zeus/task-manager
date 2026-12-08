# Relay: Company pipeline & project boards

Two Kanban boards for a data and talent operations team:

- **Companies pipeline:** partner companies move through *Qualified → Meeting set → Cold → NDA signed → Completed*.
- **Current projects:** projects move through *Candidate sourcing → Project started → Dataset prepared → Tasks in progress → Delivered → Completed → Payouts completed*.

Drag a card to another column and its stage changes. A super admin decides who can open each board.

See [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) for the product decisions.

**Stack:** Next.js 15 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS v4 · Radix · dnd-kit · PostgreSQL (Supabase) · Prisma 6 · Zod

---

## Quick start

Prerequisites: Node 20 or later, and a PostgreSQL database (Supabase or local).

```bash
npm install
cp .env.example .env       # then set DATABASE_URL, DIRECT_URL and AUTH_SECRET (openssl rand -hex 32)
npx prisma migrate deploy  # create the tables
npm run db:seed            # optional demo data (wipes the database, see below)
npm run dev                # http://localhost:3000
```

### Using Supabase
In Supabase, click **Connect** and copy two connection strings:
- **Transaction pooler** (port 6543) goes in `DATABASE_URL`. Add `?pgbouncer=true&connection_limit=10` to the end.
- **Session pooler** (port 5432) goes in `DIRECT_URL`.

Don't use the "Direct connection" string. It only works over IPv6.

After running `migrate deploy`, enable row-level security on the tables so Supabase's public Data API can't read them. Run this in the SQL editor; the app connects as the owner, so it isn't affected:
```sql
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP; END $$;
```

### Start with real data instead of the demo
```bash
npm run create-admin -- "Your Name" you@company.com "a-strong-password" "Company name"
```
This creates the organization, the default columns and your super admin account. You then add everyone else from the **Users** page.

### Demo accounts
`npm run db:seed` loads demo data. All demo accounts use the password `Password123!`.

| Email | Role | Can open |
|---|---|---|
| `aditi@northstar.dev` | Super admin | Everything, plus the Users page |
| `vikram@northstar.dev` | Member | Both boards |
| `priya@northstar.dev` | Member | Current projects |
| `arjun@northstar.dev` | Member | Companies pipeline |
| `kavya@northstar.dev` | Member | Nothing yet. Shows the "no access" screen |

The seed **deletes everything** first. It refuses to run once the database contains any user whose email doesn't end in `@northstar.dev`.

### Scripts
| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run create-admin -- …` | Create a real super admin and the default columns |
| `npm run db:seed` | Reset to demo data (blocked once real users exist) |
| `npm run db:deploy` | Apply migrations |
| `npm run db:local` | Start a project-local Postgres on port 5433 (optional) |
| `npm test` | Integration tests. They use a throwaway organization and clean up after themselves |
| `npm run typecheck` / `lint` | Type check and lint |

---

## How it works

### Boards
- The two buttons at the top switch between **Companies pipeline** and **Current projects**. You only see the boards you have access to.
- **Drag and drop** cards between columns to change their stage, or within a column to reorder them. Every move is saved and recorded in the card's history.
- **Add** a card with the button at the top right, or with **+ New company / + New project** on a column to add it straight into that stage. You can add tasks in the same window.
- **Click** a card to edit it, change its stage, see its history or delete it.
- **Search** cards, or filter by POC. *My cards* shows the cards you're POC of.

### Cards
- **Company:** name, contact person, contact email, website and notes.
- **Project:** project name, company, internal or external, payout details and description.
  - Pick the company from a dropdown of the pipeline, or choose *Other* and type a name that isn't in the pipeline.
  - Linked projects follow the company if it's renamed.
  - A company's window lists its projects, with an **Add project for this company** button.

### Tasks
- Any card (company or project) can have **tasks**, such as "Send NDA", "Schedule demo" or "Share payout sheet".
- Click **+ Add task** at the bottom of any card (or open the card and use its **Tasks** box), type the task, pick who it's for and an optional due date, then click **Assign task**.
- Cards on the board show task progress (for example *1/3*), overdue tasks in red, and avatars of the people with open tasks.
- **My tasks** in the sidebar lists everything assigned to you, grouped into overdue, due today, upcoming and no date. Tick tasks off there or on the card. Clicking a task opens its card.
- Anyone who can open a board can add, assign and complete tasks on it. Every change appears in the card's history.
- The **person filter** on a board (*Mine*, or a name) shows cards where that person is the POC **or** has an open task.

- **Bulk add tasks** (button on each board and on My tasks) is for after a stand-up: one row per task, with company/project, task, person and due date. Paste a list from your notes and each line becomes a row. New rows copy the card and person above. Everything saves in one go, or nothing does if a row is wrong.

### Slack
Set `SLACK_BOT_TOKEN` and `SLACK_DEFAULT_CHANNEL_ID` in `.env` and restart the app. Leave them empty to switch Slack off.
- **Task assigned:** the person gets a Slack DM with the task, the card (linked) and the due date. Several tasks at once arrive as one message. People are matched by email, so their Relay email must be the same as their Slack email. Nobody gets a DM for a task they gave themselves.
- **Card moved to another column:** a post goes to the channel, for example *Zenith Fintech moved Meeting set → NDA signed · by Aditi · POC Vikram*. Reordering within a column doesn't post. You can use `SLACK_COMPANIES_CHANNEL_ID` / `SLACK_PROJECTS_CHANNEL_ID` to send each board to its own channel.
- The bot needs the scopes `chat:write`, `chat:write.public`, `users:read` and `users:read.email`. For a **private** channel, invite the bot first (`/invite @your-bot`).
- If Slack is down or misconfigured, the app keeps working and the error is logged.
- Links in messages use `APP_URL`, so set it to the real address once deployed. `localhost` links only open on your own computer.

### POCs
- Whoever adds a card becomes its **POC**. A super admin can choose someone else when adding it, or change the POC later.
- Projects can also have a **different POC for each stage**, for example one person for *Candidate sourcing* and another for *Payouts completed*.
  - The card shows the POC of its current stage, labelled *Stage POC*.
  - If that stage has no POC of its own, the card shows the project POC.
  - Only super admins assign POCs.

### Columns
Super admins click **Edit columns** to rename, add, reorder or delete columns. A column can only be deleted when it's empty. The same board can serve different kinds of work, such as candidate sourcing projects or data creation projects.

### Users and access
| | Super admin | Member with access to a board | Member without access |
|---|---|---|---|
| See the board | ✅ all boards | ✅ | — (404) |
| Add, edit, move and delete cards | ✅ | ✅ | — |
| Assign or change POCs | ✅ | — (becomes POC of what they add) | — |
| Edit columns | ✅ | — | — |
| Users page: add users, board access, passwords, deactivate | ✅ | — | — |

Every rule is enforced on the server, in `src/server/auth/access.ts` and `src/server/services/*`. The UI only hides buttons. Everyone can change their own password from the menu at the bottom left.

---

## Architecture

```
src/
  app/
    (auth)/login                 sign-in
    (app)/boards/[board]         the Kanban board (companies | projects)
    (app)/users                  super admin: users and board access
  server/
    auth/                        session cookie (jose JWT), bcrypt passwords, access rules
    services/boards.ts           cards, drag-and-drop moves, POCs, columns, history
    services/users.ts            users, board access, passwords
    actions/                     server actions: Zod validation → service
  components/board/              board view (dnd-kit), card dialog, column editor
  components/users/              users page
prisma/                          schema, migration, seed
scripts/create-admin.ts          first super admin for a real workspace
tests/boards.test.ts             integration tests
```

Data model:
- **User** has a `role` of `ADMIN` or `MEMBER`. **BoardAccess** records which board(s) a member can open.
- **Stage** is a column on a board, with a position.
- **Company** and **Project** are the cards: each has a stage, a position within its column, a POC and a creator.
- **ProjectStagePoc** stores a per-stage POC on a project.
- **Activity** is the history of each card.

## Limitations
- Users are created by a super admin, who shares the starting password with them. There are no email invites or password-reset emails.
- There are no comments or attachments on cards yet, and Slack is notifications only (you can't create or tick off tasks from Slack). The previous, larger version of the app (tasks, notes, dashboard, Slack) is saved in `Task Note - backup before boards.tar.gz` on the Desktop.
- Pages take about 1–2 seconds when the app runs far from the database, for example on a laptop in India talking to Supabase in Singapore. Deploy the app in the same region as the database.

## Deploys

Every push to `main` on GitHub builds and deploys the live site on Netlify automatically.
