"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addStageAction, deleteStageAction, renameStageAction, reorderStagesAction } from "@/server/actions/boards";
import { BOARD_META, type BoardT } from "@/lib/constants";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Stage = { id: string; name: string };

/** Super admin: rename, add, remove and reorder the columns of a board. Each change saves immediately. */
export function StageEditor({
  open,
  onOpenChange,
  board,
  stages,
  columns,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  board: BoardT;
  stages: Stage[];
  columns: Record<string, string[]>;
}) {
  const [names, setNames] = React.useState<Record<string, string>>({});
  React.useEffect(() => setNames(Object.fromEntries(stages.map((s) => [s.id, s.name]))), [stages]);
  const [newName, setNewName] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return toast.error(r.error), false;
    if (done) toast.success(done);
    return true;
  };

  const move = (i: number, dir: -1 | 1) => {
    const ids = stages.map((s) => s.id);
    [ids[i], ids[i + dir]] = [ids[i + dir]!, ids[i]!];
    act(() => reorderStagesAction(board, ids));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Columns · ${BOARD_META[board].label}`} description="Changes save as you make them and apply for everyone." className="max-w-md">
        <div className="space-y-2 p-5">
          {stages.map((s, i) => {
            const count = columns[s.id]?.length ?? 0;
            return (
              <div key={s.id} className="flex items-center gap-1.5">
                <span className="w-5 text-right text-[12px] tabular-nums text-fg-subtle">{i + 1}</span>
                <Input
                  value={names[s.id] ?? s.name}
                  onChange={(e) => setNames({ ...names, [s.id]: e.target.value })}
                  onBlur={() => {
                    const n = (names[s.id] ?? "").trim();
                    if (n && n !== s.name) act(() => renameStageAction(s.id, n), "Column renamed");
                    else setNames({ ...names, [s.id]: s.name });
                  }}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  maxLength={40}
                  aria-label={`Column ${i + 1} name`}
                />
                <span className="w-8 text-center text-[11px] tabular-nums text-fg-subtle" title={`${count} cards`}>{count}</span>
                <Button size="icon-sm" variant="ghost" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move left"><ArrowUp /></Button>
                <Button size="icon-sm" variant="ghost" disabled={busy || i === stages.length - 1} onClick={() => move(i, 1)} aria-label="Move right"><ArrowDown /></Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy || count > 0}
                  title={count > 0 ? "Move its cards out first" : "Delete column"}
                  onClick={() => confirm(`Delete the "${s.name}" column?`) && act(() => deleteStageAction(s.id), "Column deleted")}
                  aria-label="Delete column"
                  className="hover:text-danger"
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          <form
            className="flex gap-2 border-t border-border pt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (newName.trim() && (await act(() => addStageAction(board, newName.trim()), "Column added"))) setNewName("");
            }}
          >
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New column name" maxLength={40} />
            <Button type="submit" variant="secondary" disabled={busy || !newName.trim()}><Plus /> Add</Button>
          </form>
          <p className="text-[12px] text-fg-subtle">Arrows move a column left or right on the board. A column can only be deleted when it&rsquo;s empty.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
