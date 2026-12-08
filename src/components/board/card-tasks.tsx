"use client";
import * as React from "react";
import { format } from "date-fns";
import { Check, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addTaskAction,
  deleteTaskAction,
  updateTaskAction,
} from "@/server/actions/tasks";
import type { BoardT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { useWorkspace } from "@/components/layout/workspace-context";

export type CardTaskT = {
  id: string;
  title: string;
  done: boolean;
  dueDate: Date | string | null;
  assignee: { id: string; name: string } | null;
};

/** "YYYY-MM-DD" for a date-only value (stored as UTC midnight). */
export const dayStr = (d: Date | string | null) =>
  d ? new Date(d).toISOString().slice(0, 10) : "";
export const todayStr = () => format(new Date(), "yyyy-MM-dd");
export const isOverdue = (t: {
  done: boolean;
  dueDate: Date | string | null;
}) => !t.done && !!t.dueDate && dayStr(t.dueDate) < todayStr();

/** A task typed while a card is still being created; saved together with the card. */
export type DraftTask = { title: string; assigneeId: string | null; dueDate: string | null };

/**
 * To-dos on a card, each assigned to one person. Every change saves immediately.
 * With `cardId` null (a card being added), tasks are kept as drafts and saved with the card.
 */
export function CardTasks({
  board,
  cardId,
  tasks,
  defaultAssignee,
  autoFocus,
  drafts = [],
  onDrafts,
}: {
  board: BoardT;
  cardId: string | null;
  tasks: CardTaskT[];
  defaultAssignee: string;
  autoFocus?: boolean;
  drafts?: DraftTask[];
  onDrafts?: (d: DraftTask[]) => void;
}) {
  const ws = useWorkspace();
  const [title, setTitle] = React.useState("");
  const [who, setWho] = React.useState(defaultAssignee);
  const [due, setDue] = React.useState("");
  const boxRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (!autoFocus) return;
    // Wait for the dialog to finish opening (it moves focus itself)
    const t = setTimeout(() => {
      boxRef.current?.scrollIntoView({ block: "center" });
      inputRef.current?.focus();
    }, 120);
    return () => clearTimeout(t);
  }, [autoFocus]);
  // Ticks show instantly; the server's answer replaces them on refresh
  const [ticked, setTicked] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => setTicked({}), [tasks]);
  const isDone = (t: CardTaskT) => ticked[t.id] ?? t.done;

  // Tasks being saved: shown straight away, replaced by the real row when the server answers
  const [adding, setAdding] = React.useState<{ key: number; title: string; who: string; due: string }[]>([]);

  // The action's revalidatePath sends the fresh card back with its answer, so no extra page reload
  const save = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    const r = await fn();
    if (!r.ok) toast.error(r.error);
    return r.ok;
  };

  const add = async () => {
    if (!title.trim()) return;
    if (!cardId) {
      onDrafts?.([...drafts, { title: title.trim(), assigneeId: who || null, dueDate: due || null }]);
      setTitle("");
      setDue("");
      inputRef.current?.focus();
      return;
    }
    // Show it immediately and clear the box so the next task can be typed while this one saves
    const item = { key: Date.now() + Math.random(), title: title.trim(), who, due };
    setAdding((a) => [...a, item]);
    setTitle("");
    setDue("");
    inputRef.current?.focus();
    const r = await addTaskAction(board, cardId, { title: item.title, assigneeId: item.who || null, dueDate: item.due || null });
    setAdding((a) => a.filter((x) => x.key !== item.key));
    if (!r.ok) {
      toast.error(r.error);
      setTitle((t) => t || item.title); // give the text back so it isn't lost
      return;
    }
    const name = ws.users.find((u) => u.id === item.who)?.name;
    toast.success(name ? `Assigned to ${name}` : "Task added");
  };

  const open = tasks.filter((t) => !isDone(t)).length;
  return (
    <div
      ref={boxRef}
      className="rounded-xl border border-accent/25 bg-accent-soft/30 p-3"
    >
      <div className="mb-2 flex items-baseline gap-2">
        <Label className="mb-0 text-[13px] font-semibold text-fg">Tasks</Label>
        <span className="text-[12px] text-fg-subtle">
          Assign work on this card to anyone
        </span>
        {tasks.length ? (
          <span className="ml-auto text-[11px] tabular-nums text-fg-subtle">
            {tasks.length - open} of {tasks.length} done
          </span>
        ) : null}
      </div>
      {tasks.length ? (
        <ul className="mb-2 divide-y divide-border rounded-lg border border-border bg-panel">
          {tasks.map((t) => (
            <li
              key={t.id}
              className="flex flex-wrap items-center gap-2 px-2 py-1.5 text-[13px] sm:flex-nowrap"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={isDone(t)}
                aria-label={`Mark "${t.title}" ${isDone(t) ? "not done" : "done"}`}
                onClick={async () => {
                  const next = !isDone(t);
                  setTicked((m) => ({ ...m, [t.id]: next }));
                  if (
                    !(await save(() => updateTaskAction(t.id, { done: next })))
                  )
                    setTicked((m) => ({ ...m, [t.id]: !next }));
                }}
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded border",
                  isDone(t)
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-border-strong hover:border-accent",
                )}
              >
                {isDone(t) ? <Check className="size-3" /> : null}
              </button>
              <TitleInput
                task={{ ...t, done: isDone(t) }}
                onSave={(v) => save(() => updateTaskAction(t.id, { title: v }))}
              />
              <Select
                value={t.assignee?.id ?? ""}
                onChange={(e) =>
                  save(() =>
                    updateTaskAction(t.id, {
                      assigneeId: e.target.value || null,
                    }),
                  )
                }
                className="h-7 w-36 text-[12px]"
                aria-label={`Assignee for "${t.title}"`}
              >
                <option value="">Unassigned</option>
                {ws.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
                {t.assignee &&
                !ws.users.some((u) => u.id === t.assignee!.id) ? (
                  <option value={t.assignee.id}>
                    {t.assignee.name} (inactive)
                  </option>
                ) : null}
              </Select>
              <Input
                type="date"
                value={dayStr(t.dueDate)}
                onChange={(e) =>
                  save(() =>
                    updateTaskAction(t.id, { dueDate: e.target.value || null }),
                  )
                }
                className={cn(
                  "h-7 w-[8.5rem] text-[12px]",
                  isOverdue(t) &&
                    "border-red-400 text-red-600 dark:text-red-400",
                )}
                aria-label={`Due date for "${t.title}"`}
                title={isOverdue(t) ? "Overdue" : "Due date"}
              />
              <button
                type="button"
                onClick={() =>
                  confirm(`Remove "${t.title}"?`) &&
                  save(() => deleteTaskAction(t.id))
                }
                className="rounded p-1 text-fg-subtle hover:bg-muted hover:text-danger"
                aria-label={`Remove "${t.title}"`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : drafts.length ? (
        <ul className="mb-2 divide-y divide-border rounded-lg border border-border bg-panel">
          {drafts.map((d, i) => (
            <li key={i} className="flex items-center gap-2 px-2 py-1.5 text-[13px]">
              <span className="size-4 shrink-0 rounded border border-border-strong" />
              <span className="min-w-0 flex-1 truncate">{d.title}</span>
              <span className="shrink-0 text-[12px] text-fg-muted">
                {ws.users.find((u) => u.id === d.assigneeId)?.name ?? "Unassigned"}
                {d.dueDate ? ` · due ${format(new Date(d.dueDate + "T00:00"), "d MMM")}` : ""}
              </span>
              <button
                type="button"
                onClick={() => onDrafts?.(drafts.filter((_, j) => j !== i))}
                className="rounded p-1 text-fg-subtle hover:bg-muted hover:text-danger"
                aria-label={`Remove "${d.title}"`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-2 text-[12px] text-fg-muted">
          No tasks yet. Type one below, pick who should do it, and click{" "}
          <b>Assign task</b>.
        </p>
      )}
      {adding.length ? (
        <ul className="mb-2 divide-y divide-border rounded-lg border border-dashed border-border bg-panel/60" aria-label="Saving tasks">
          {adding.map((a) => (
            <li key={a.key} className="flex items-center gap-2 px-2 py-1.5 text-[13px] text-fg-muted">
              <span className="size-4 shrink-0 animate-pulse rounded border border-border-strong" />
              <span className="min-w-0 flex-1 truncate">{a.title}</span>
              <span className="shrink-0 text-[12px] text-fg-subtle">
                {ws.users.find((u) => u.id === a.who)?.name ?? "Unassigned"} · saving…
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <Input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault(); // don't submit the card form
            add();
          }
        }}
        placeholder="What needs doing? e.g. Send NDA to the client"
        maxLength={200}
        aria-label="New task"
        className="bg-panel"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <span className="whitespace-nowrap text-[12px] text-fg-muted">Assign to</span>
        <Select
          value={who}
          onChange={(e) => setWho(e.target.value)}
          className="w-40 bg-panel text-[12px]"
          aria-label="Assign new task to"
        >
          <option value="">Unassigned</option>
          {ws.users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
        <span className="text-[12px] text-fg-muted">due</span>
        <Input
          type="date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="w-[8.5rem] bg-panel text-[12px]"
          aria-label="New task due date"
          title="Due date (optional)"
        />
        <Button
          type="button"
          onClick={() => (title.trim() ? add() : inputRef.current?.focus())}
          className="sm:ml-auto"
        >
          <Plus /> Assign task
        </Button>
      </div>
    </div>
  );
}

function TitleInput({
  task,
  onSave,
}: {
  task: CardTaskT;
  onSave: (v: string) => void;
}) {
  const [v, setV] = React.useState(task.title);
  React.useEffect(() => setV(task.title), [task.title]);
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() =>
        v.trim() && v.trim() !== task.title
          ? onSave(v.trim())
          : setV(task.title)
      }
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
      maxLength={200}
      aria-label="Task title"
      className={cn(
        "min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 outline-none focus:bg-subtle",
        task.done && "text-fg-subtle line-through",
      )}
    />
  );
}
