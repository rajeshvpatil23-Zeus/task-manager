import "server-only";
import { format } from "date-fns";
import type { Board } from "@prisma/client";
import { db } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { BOARD_META } from "@/lib/constants";
import { dm, esc, link, postMessage, safely } from "@/server/slack";

/** Slack notifications. Called from server actions after the change is saved. */

const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const cardUrl = (board: Board, id: string) => `${appUrl()}/boards/${BOARD_META[board].slug}?open=${id}`;

/** Channel for stage changes: per-board override, else the default channel. */
function stageChannel(board: Board) {
  const own = board === "COMPANIES" ? process.env.SLACK_COMPANIES_CHANNEL_ID : process.env.SLACK_PROJECTS_CHANNEL_ID;
  return own?.trim() || process.env.SLACK_DEFAULT_CHANNEL_ID?.trim() || "";
}

/** DM each assignee about their new task(s). People aren't pinged about tasks they gave themselves. */
export function notifyTasksAssigned(actor: SessionUser, taskIds: string[]) {
  return safely("task DM", async () => {
    if (!taskIds.length) return;
    const tasks = await db.cardTask.findMany({
      where: { id: { in: taskIds }, orgId: actor.orgId, assigneeId: { not: null }, done: false },
      select: {
        title: true,
        dueDate: true,
        assignee: { select: { id: true, email: true, isActive: true } },
        company: { select: { id: true, name: true } },
        project: { select: { id: true, name: true, companyName: true } },
      },
    });
    // One message per person, even when a bulk add gives them several tasks
    const byPerson = new Map<string, typeof tasks>();
    for (const t of tasks) {
      if (!t.assignee?.isActive || t.assignee.id === actor.id) continue;
      byPerson.set(t.assignee.email, [...(byPerson.get(t.assignee.email) ?? []), t]);
    }
    for (const [email, list] of byPerson) {
      const lines = list.map((t) => {
        const board: Board = t.company ? "COMPANIES" : "PROJECTS";
        const card = t.company ?? t.project!;
        const where = t.project?.companyName ? `${card.name} · ${t.project.companyName}` : card.name;
        const due = t.dueDate ? ` · due ${format(new Date(t.dueDate.toISOString().slice(0, 10) + "T00:00"), "EEE d MMM")}` : "";
        return `• *${esc(t.title)}*  —  ${link(cardUrl(board, card.id), where)}${due}`;
      });
      const head = list.length === 1 ? `${esc(actor.name)} assigned you a task in Relay:` : `${esc(actor.name)} assigned you ${list.length} tasks in Relay:`;
      const text = `${head}\n${lines.join("\n")}`;
      await dm(email, text, [{ type: "section", text: { type: "mrkdwn", text } }]);
    }
  });
}

/** Post to the board's channel when a card moves to a different column. */
export function notifyStageChange(actor: SessionUser, board: Board, cardId: string, from: string, to: string) {
  return safely("stage post", async () => {
    const channel = stageChannel(board);
    if (!channel || from === to) return;
    const sel = { name: true, poc: { select: { name: true } } } as const;
    const card: { name: string; companyName?: string | null; poc: { name: string } | null } | null =
      board === "COMPANIES"
        ? await db.company.findUnique({ where: { id: cardId }, select: sel })
        : await db.project.findUnique({ where: { id: cardId }, select: { ...sel, companyName: true } });
    if (!card) return;
    const sub = card.companyName ? ` (${esc(card.companyName)})` : "";
    const icon = board === "COMPANIES" ? ":office:" : ":file_folder:";
    const text = `${icon} ${link(cardUrl(board, cardId), card.name)}${sub} moved *${esc(from)}* → *${esc(to)}*`;
    const meta = `${BOARD_META[board].label} · by ${esc(actor.name)}${card.poc ? ` · POC ${esc(card.poc.name)}` : ""}`;
    await postMessage(channel, `${text} — ${meta}`, [
      { type: "section", text: { type: "mrkdwn", text } },
      { type: "context", elements: [{ type: "mrkdwn", text: meta }] },
    ]);
  });
}
