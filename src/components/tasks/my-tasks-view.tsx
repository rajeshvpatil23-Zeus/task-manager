"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Building2, Check, FolderKanban, ListChecks } from "lucide-react";
import { toast } from "sonner";
import { updateTaskAction } from "@/server/actions/tasks";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { BulkTasksDialog } from "./bulk-tasks-dialog";
import { dayStr, isOverdue, todayStr } from "@/components/board/card-tasks";

type T = {
  id: string;
  title: string;
  done: boolean;
  dueDate: Date | null;
  company: { id: string; name: string; stage: { name: string } } | null;
  project: { id: string; name: string; companyName: string | null; stage: { name: string } } | null;
};

const GROUPS = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Due today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "none", label: "No due date" },
  { key: "done", label: "Completed" },
] as const;

function groupOf(t: T) {
  if (t.done) return "done";
  if (!t.dueDate) return "none";
  if (isOverdue(t)) return "overdue";
  return dayStr(t.dueDate) === todayStr() ? "today" : "upcoming";
}

export function MyTasksView({ tasks, showDone }: { tasks: T[]; showDone: boolean }) {
  const router = useRouter();
  const [pending, setPending] = React.useState<Record<string, boolean>>({});
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const toggle = async (t: T) => {
    setPending((p) => ({ ...p, [t.id]: !t.done }));
    const r = await updateTaskAction(t.id, { done: !t.done });
    if (!r.ok) {
      toast.error(r.error);
      router.refresh();
    } else if (!t.done) toast.success(`Done: ${t.title}`);
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== t.id)));
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">My tasks</h1>
          <p className="mt-1 text-[13px] text-fg-muted">Tasks assigned to you on company and project cards. Tick them off here or on the card.</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href={showDone ? "/my-tasks" : "/my-tasks?done=1"} className="text-[13px] text-accent hover:underline">
            {showDone ? "Hide completed" : "Show completed"}
          </Link>
          <Button onClick={() => setBulkOpen(true)}>
            <ListChecks /> Bulk add tasks
          </Button>
        </div>
      </div>
      <BulkTasksDialog open={bulkOpen} onOpenChange={setBulkOpen} />

      {!tasks.length ? (
        <EmptyState icon={<ListChecks />} title="Nothing assigned to you" description="When someone assigns you a task on a company or project card, it shows up here." />
      ) : (
        <div className="space-y-5">
          {GROUPS.map((g) => {
            const list = tasks.filter((t) => groupOf(t) === g.key);
            if (!list.length) return null;
            return (
              <section key={g.key}>
                <h2 className={cn("mb-1.5 text-[12px] font-semibold uppercase tracking-wide", g.key === "overdue" ? "text-red-600 dark:text-red-400" : "text-fg-subtle")}>
                  {g.label} <span className="font-normal tabular-nums">{list.length}</span>
                </h2>
                <ul className="divide-y divide-border rounded-xl border border-border bg-panel">
                  {list.map((t) => {
                    const done = pending[t.id] ?? t.done;
                    const card = t.company
                      ? { href: `/boards/companies?open=${t.company.id}`, name: t.company.name, stage: t.company.stage.name, icon: Building2 }
                      : { href: `/boards/projects?open=${t.project!.id}`, name: t.project!.name, stage: t.project!.stage.name, icon: FolderKanban };
                    return (
                      <li key={t.id} className="flex items-start gap-3 px-4 py-2.5">
                        <button
                          role="checkbox"
                          aria-checked={done}
                          aria-label={`Mark "${t.title}" ${done ? "not done" : "done"}`}
                          onClick={() => toggle(t)}
                          disabled={t.id in pending}
                          className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border", done ? "border-emerald-600 bg-emerald-600 text-white" : "border-border-strong hover:border-accent")}
                        >
                          {done ? <Check className="size-3" /> : null}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-[13px] font-medium", done && "text-fg-subtle line-through")}>{t.title}</p>
                          <Link href={card.href} className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-[12px] text-fg-muted hover:text-accent">
                            <card.icon className="size-3 shrink-0" />
                            <span className="truncate">{card.name}</span>
                            <span className="shrink-0 text-fg-subtle">· {card.stage}</span>
                          </Link>
                        </div>
                        {t.dueDate ? (
                          <span className={cn("shrink-0 text-[12px] tabular-nums", isOverdue(t) ? "font-medium text-red-600 dark:text-red-400" : "text-fg-muted")}>
                            {format(new Date(`${dayStr(t.dueDate)}T00:00:00`), "d MMM")}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
