"use client";
import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { bulkAddTasksAction, taskTargetsAction } from "@/server/actions/tasks";
import type { BoardT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { useWorkspace } from "@/components/layout/workspace-context";

type Targets = {
  companies: { id: string; name: string; pocId: string | null }[];
  projects: { id: string; name: string; companyName: string | null; pocId: string | null }[];
};
/** `card` is "COMPANIES:<id>" or "PROJECTS:<id>" so one dropdown can hold both boards. */
type Row = { key: number; card: string; title: string; who: string; due: string };

let nextKey = 1;
const blank = (from?: Row): Row => ({ key: nextKey++, card: from?.card ?? "", title: "", who: from?.who ?? "", due: from?.due ?? "" });

/** Strip list markers people paste from notes: "- ", "* ", "• ", "1. ", "[ ] ". */
const cleanLine = (l: string) => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[\s?\])\s*/, "").trim();

/**
 * Add many tasks in one go, e.g. straight after a stand-up.
 * Each row: which company/project, what to do, who does it, when. New rows copy the card and
 * person from the row above; pasting several lines into a task box makes one row per line.
 */
export function BulkTasksDialog({ open, onOpenChange, defaultBoard }: { open: boolean; onOpenChange: (o: boolean) => void; defaultBoard?: BoardT }) {
  const ws = useWorkspace();
  const [targets, setTargets] = React.useState<Targets | null>(null);
  const [rows, setRows] = React.useState<Row[]>(() => [blank(), blank(), blank()]);
  const [errors, setErrors] = React.useState<Set<number>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const titleRefs = React.useRef(new Map<number, HTMLInputElement>());
  const focusKey = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!open) return;
    taskTargetsAction().then((r) => (r.ok ? setTargets(r.data) : toast.error(r.error)));
  }, [open]);

  React.useEffect(() => {
    if (focusKey.current != null) {
      titleRefs.current.get(focusKey.current)?.focus();
      focusKey.current = null;
    }
  });

  const update = (key: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setErrors((e) => (e.has(key) ? new Set([...e].filter((k) => k !== key)) : e));
  };

  const pocOf = (card: string) => {
    const [b, id] = card.split(":");
    const list = b === "COMPANIES" ? targets?.companies : targets?.projects;
    return list?.find((c) => c.id === id)?.pocId ?? "";
  };

  const addRowAfter = (key: number) => {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      const row = blank(rs[i]);
      focusKey.current = row.key;
      return [...rs.slice(0, i + 1), row, ...rs.slice(i + 1)];
    });
  };

  const onPaste = (row: Row, e: React.ClipboardEvent<HTMLInputElement>) => {
    const lines = e.clipboardData.getData("text").split(/\r?\n/).map(cleanLine).filter(Boolean);
    if (lines.length < 2) return; // a normal single-line paste
    e.preventDefault();
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === row.key);
      const made = lines.map((title, j) => (j === 0 ? { ...row, title: row.title ? `${row.title} ${title}` : title } : { ...blank(row), title }));
      // Drop empty rows that followed, so pasted lines don't leave gaps
      const rest = rs.slice(i + 1);
      const tail = rest.findIndex((r) => r.title || r.card !== row.card);
      return [...rs.slice(0, i), ...made, ...(tail === -1 ? [] : rest.slice(tail))];
    });
    toast.success(`${lines.length} tasks pasted. Check the person and card for each.`);
  };

  const filled = rows.filter((r) => r.title.trim());
  const save = async () => {
    const bad = new Set(filled.filter((r) => !r.card).map((r) => r.key));
    if (!filled.length) return toast.error("Type at least one task.");
    if (bad.size) {
      setErrors(bad);
      return toast.error("Pick a company or project for the highlighted tasks.");
    }
    setBusy(true);
    const r = await bulkAddTasksAction(
      filled.map((x) => {
        const [board, cardId] = x.card.split(":");
        return { board: board as BoardT, cardId, title: x.title, assigneeId: x.who || null, dueDate: x.due || null };
      }),
    );
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${r.data.count} ${r.data.count === 1 ? "task" : "tasks"} assigned`);
    setRows([blank(), blank(), blank()]);
    setErrors(new Set());
    onOpenChange(false);
  };

  const close = (o: boolean) => {
    if (!o && filled.length && !confirm(`Discard ${filled.length} unsaved ${filled.length === 1 ? "task" : "tasks"}?`)) return;
    if (!o) setRows([blank(), blank(), blank()]);
    onOpenChange(o);
  };

  const companyGroup = targets?.companies.length ? (
    <optgroup label="Companies pipeline">
      {targets.companies.map((c) => <option key={c.id} value={`COMPANIES:${c.id}`}>{c.name}</option>)}
    </optgroup>
  ) : null;
  const projectGroup = targets?.projects.length ? (
    <optgroup label="Current projects">
      {targets.projects.map((p) => <option key={p.id} value={`PROJECTS:${p.id}`}>{p.name}{p.companyName ? ` · ${p.companyName}` : ""}</option>)}
    </optgroup>
  ) : null;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title="Bulk add tasks"
        description="One row per task. Paste a list from your notes to fill many rows at once. New rows copy the card and person above."
        className="top-[6vh] max-w-4xl"
      >
        <div className="max-h-[70vh] overflow-y-auto p-5">
          <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_9.5rem_8.5rem_1.75rem] gap-2 px-0.5 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-fg-subtle sm:grid">
            <span>Company or project</span>
            <span>Task</span>
            <span>Assign to</span>
            <span>Due</span>
            <span />
          </div>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={r.key} className="grid grid-cols-1 gap-2 rounded-lg sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_9.5rem_8.5rem_1.75rem] sm:rounded-none">
                <Select
                  value={r.card}
                  onChange={(e) => {
                    const card = e.target.value;
                    // Fill in the card's POC when no one is picked yet
                    update(r.key, { card, who: r.who || pocOf(card) });
                  }}
                  className={cn("text-[12px]", errors.has(r.key) && "border-red-500 ring-1 ring-red-500/40")}
                  aria-label={`Card for task ${i + 1}`}
                  disabled={!targets}
                >
                  <option value="">{targets ? "Pick company / project…" : "Loading…"}</option>
                  {defaultBoard === "PROJECTS" ? <>{projectGroup}{companyGroup}</> : <>{companyGroup}{projectGroup}</>}
                </Select>
                <Input
                  ref={(el) => {
                    if (el) titleRefs.current.set(r.key, el);
                    else titleRefs.current.delete(r.key);
                  }}
                  value={r.title}
                  onChange={(e) => update(r.key, { title: e.target.value })}
                  onPaste={(e) => onPaste(r, e)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (e.metaKey || e.ctrlKey) return void save();
                      if (i === rows.length - 1 || rows[i + 1].title) addRowAfter(r.key);
                      else titleRefs.current.get(rows[i + 1].key)?.focus();
                    }
                  }}
                  placeholder={i === 0 ? "e.g. Send NDA to the client" : "Task"}
                  maxLength={200}
                  aria-label={`Task ${i + 1}`}
                />
                <Select value={r.who} onChange={(e) => update(r.key, { who: e.target.value })} className="text-[12px]" aria-label={`Assign task ${i + 1} to`}>
                  <option value="">Unassigned</option>
                  {ws.users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === ws.me.id ? " (me)" : ""}</option>)}
                </Select>
                <Input type="date" value={r.due} onChange={(e) => update(r.key, { due: e.target.value })} className="text-[12px]" aria-label={`Due date for task ${i + 1}`} />
                <button
                  type="button"
                  onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}
                  className="flex items-center justify-center rounded text-fg-subtle hover:bg-muted hover:text-danger"
                  aria-label={`Remove row ${i + 1}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => addRowAfter(rows[rows.length - 1].key)} className="mt-3 flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
            <Plus className="size-3.5" /> Add row
          </button>
        </div>
        <div className="flex items-center gap-3 border-t border-border px-5 py-3">
          <span className="text-[12px] text-fg-subtle">Enter: next row · ⌘/Ctrl + Enter: save</span>
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" onClick={() => close(false)}>Cancel</Button>
            <Button type="button" onClick={save} disabled={busy || !filled.length}>
              {busy ? "Saving…" : filled.length > 1 ? `Assign ${filled.length} tasks` : "Assign task"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
