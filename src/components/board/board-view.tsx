"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Building2, Columns3, FolderKanban, Globe, ListChecks, Plus, Search, User, Wallet } from "lucide-react";
import { toast } from "sonner";
import type { BoardData, CompanyCard, ProjectCard } from "@/server/services/boards";
import { moveCardAction } from "@/server/actions/boards";
import { BOARD_META, type BoardT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Avatar, Badge } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { useWorkspace } from "@/components/layout/workspace-context";
import { CardDialog } from "./card-dialog";
import { BulkTasksDialog } from "@/components/tasks/bulk-tasks-dialog";
import { StageEditor } from "./stage-editor";
import { isOverdue } from "./card-tasks";

export type AnyCard = CompanyCard | ProjectCard;
type Columns = Record<string, string[]>;

const columnsFrom = (stages: { id: string }[], cards: AnyCard[]): Columns =>
  Object.fromEntries(stages.map((s) => [s.id, cards.filter((c) => c.stageId === s.id).map((c) => c.id)]));

/** The POC shown on a card: the stage's own POC on project cards, else the card's POC. */
export function cardPoc(card: AnyCard) {
  if ("stagePocs" in card) {
    const s = card.stagePocs.find((x) => x.stageId === card.stageId);
    if (s) return { user: s.user, stage: true };
  }
  return { user: card.poc, stage: false };
}

export function BoardView({ data }: { data: BoardData }) {
  const ws = useWorkspace();
  const router = useRouter();
  const board = data.board as BoardT;
  const cards: AnyCard[] = board === "COMPANIES" ? data.companies : data.projects;
  const byId = React.useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const isAdmin = ws.me.role === "ADMIN";

  // Column contents are local state so drags feel instant; they resync whenever the server sends new data.
  const [columns, setColumns] = React.useState<Columns>(() => columnsFrom(data.stages, cards));
  React.useEffect(() => setColumns(columnsFrom(data.stages, cards)), [data.stages, cards]);

  const [q, setQ] = React.useState("");
  const [pocFilter, setPocFilter] = React.useState("");
  const visible = React.useCallback(
    (id: string) => {
      const c = byId.get(id);
      if (!c) return false;
      if (pocFilter) {
        const ids = [c.poc?.id, ...("stagePocs" in c ? c.stagePocs.map((s) => s.user.id) : []), ...c.tasks.filter((t) => !t.done).map((t) => t.assignee?.id)];
        if (!ids.includes(pocFilter)) return false;
      }
      if (!q.trim()) return true;
      const hay = [c.name, "companyName" in c ? c.companyName : c.contactName, c.poc?.name, "description" in c ? c.description : c.notes, ...c.tasks.map((t) => t.title)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q.trim().toLowerCase());
    },
    [byId, q, pocFilter],
  );

  // Dialog state: a card being edited, or a column to add a new card to
  const [editing, setEditing] = React.useState<string | null>(null);
  const [focusTasks, setFocusTasks] = React.useState(false);
  const [creatingIn, setCreatingIn] = React.useState<string | null>(null);
  const [prefillCompany, setPrefillCompany] = React.useState<string | null>(null);

  // Arriving from a company card ("Add project for this company"): open the add dialog with it linked
  const params = useSearchParams();
  const newFor = params.get("newFor");
  const openId = params.get("open");
  React.useEffect(() => {
    if (!openId) return;
    if (byId.has(openId)) setEditing(openId);
    window.history.replaceState(null, "", `/boards/${BOARD_META[board].slug}`); // tidy the URL without reloading the board
  }, [openId, byId, board]);
  React.useEffect(() => {
    if (board !== "PROJECTS" || !newFor || !data.stages[0]) return;
    setPrefillCompany(newFor);
    setCreatingIn(data.stages[0].id);
    window.history.replaceState(null, "", `/boards/${BOARD_META[board].slug}`); // tidy the URL without reloading the board
  }, [newFor, board, data.stages]);
  const [stagesOpen, setStagesOpen] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);

  // ── Drag and drop ──
  const dndId = React.useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const snapshot = React.useRef<Columns | null>(null);
  const containerOf = (id: string, cols: Columns = columns) => (id in cols ? id : Object.keys(cols).find((k) => cols[k]!.includes(id)));

  const onDragStart = (e: DragStartEvent) => {
    setActiveId(String(e.active.id));
    snapshot.current = columns;
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const from = containerOf(String(active.id));
    const to = containerOf(String(over.id));
    if (!from || !to || from === to) return;
    setColumns((prev) => {
      const target = [...prev[to]!];
      const overIndex = target.indexOf(String(over.id));
      target.splice(overIndex >= 0 ? overIndex : target.length, 0, String(active.id));
      return { ...prev, [from]: prev[from]!.filter((x) => x !== active.id), [to]: target };
    });
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    const before = snapshot.current;
    snapshot.current = null;
    const id = String(active.id);
    if (!over || !before) return setColumns(before ?? columns);
    const col = containerOf(id);
    if (!col) return;
    let next = columns;
    const list = columns[col]!;
    const overIndex = String(over.id) in columns ? list.length - 1 : list.indexOf(String(over.id));
    const oldIndex = list.indexOf(id);
    if (overIndex >= 0 && oldIndex !== overIndex) next = { ...columns, [col]: arrayMove(list, oldIndex, overIndex) };
    setColumns(next);

    const fromCol = containerOf(id, before);
    if (fromCol === col && before[col]!.join() === next[col]!.join()) return; // dropped where it started
    const shown = next[col]!.filter((x) => x === id || visible(x));
    const beforeId = shown[shown.indexOf(id) + 1] ?? null;
    const r = await moveCardAction(board, id, col, beforeId);
    if (!r.ok) {
      setColumns(before);
      toast.error(r.error);
    } else if (fromCol !== col) {
      toast.success(`Moved to ${data.stages.find((s) => s.id === col)?.name}`);
    }
    if (!r.ok) router.refresh(); // resync after a failed move; on success the action already sent back the fresh board
  };

  const meta = BOARD_META[board];
  const activeCard = activeId ? byId.get(activeId) : null;
  const total = cards.length;
  const shownTotal = cards.filter((c) => visible(c.id)).length;

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col lg:h-screen">
      {/* Header: board switcher + tools */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-6">
        <div className="flex rounded-lg border border-border bg-subtle p-0.5" role="tablist" aria-label="Boards">
          {ws.boards.map((b) => (
            <Link
              key={b}
              href={`/boards/${BOARD_META[b].slug}`}
              prefetch // load the other board in the background so switching is instant
              role="tab"
              aria-selected={b === board}
              className={cn(
                "rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                b === board ? "bg-panel text-fg shadow-sm" : "text-fg-muted hover:text-fg",
              )}
            >
              {BOARD_META[b].label}
            </Link>
          ))}
        </div>
        <span className="text-[12px] tabular-nums text-fg-subtle">
          {shownTotal === total ? `${total} ${meta.card === "company" ? "companies" : "projects"}` : `${shownTotal} of ${total} shown`}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search cards" className="w-44 pl-7" aria-label="Search cards" />
          </div>
          <Select value={pocFilter} onChange={(e) => setPocFilter(e.target.value)} className="w-40" aria-label="Filter by person" title="Cards where this person is POC or has an open task">
            <option value="">Everyone</option>
            <option value={ws.me.id}>Mine</option>
            {ws.users.filter((u) => u.id !== ws.me.id).map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </Select>
          {isAdmin ? (
            <Button variant="secondary" onClick={() => setStagesOpen(true)}>
              <Columns3 /> Edit columns
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => setBulkOpen(true)} title="Add many tasks at once, e.g. after a stand-up">
            <ListChecks /> Bulk add tasks
          </Button>
          <Button onClick={() => setCreatingIn(data.stages[0]?.id ?? null)} disabled={!data.stages.length}>
            <Plus /> Add {meta.card}
          </Button>
        </div>
      </div>

      {/* Columns */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden">
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCorners} autoScroll={{ threshold: { x: 0.06, y: 0.15 }, acceleration: 6 }} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActiveId(null); if (snapshot.current) setColumns(snapshot.current); }}>
          <div className="flex h-full select-none gap-3 p-4 sm:px-6">
            {data.stages.map((s) => {
              const ids = (columns[s.id] ?? []).filter((id) => id === activeId || visible(id));
              return (
                <Column key={s.id} id={s.id} name={s.name} count={ids.length} noun={BOARD_META[board].card} onAdd={() => setCreatingIn(s.id)}>
                  <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                    {ids.map((id) => {
                      const c = byId.get(id);
                      return c ? <SortableCard key={id} card={c} onOpen={() => { setFocusTasks(false); setEditing(id); }} onAddTask={() => { setFocusTasks(true); setEditing(id); }} /> : null;
                    })}
                  </SortableContext>
                </Column>
              );
            })}
          </div>
          <DragOverlay dropAnimation={null}>{activeCard ? <CardBody card={activeCard} dragging /> : null}</DragOverlay>
        </DndContext>
      </div>

      {editing && byId.get(editing) ? (
        <CardDialog key={editing} board={board} stages={data.stages} card={byId.get(editing)!} companyOptions={data.companyOptions} focusTasks={focusTasks} onClose={() => setEditing(null)} />
      ) : null}
      {creatingIn ? <CardDialog key={`new-${creatingIn}`} board={board} stages={data.stages} stageId={creatingIn} companyId={prefillCompany} companyOptions={data.companyOptions} onClose={() => { setCreatingIn(null); setPrefillCompany(null); }} /> : null}
      <BulkTasksDialog open={bulkOpen} onOpenChange={setBulkOpen} defaultBoard={board} />
      {isAdmin ? <StageEditor open={stagesOpen} onOpenChange={setStagesOpen} board={board} stages={data.stages} columns={columns} /> : null}
    </div>
  );
}

function Column({ id, name, count, noun, onAdd, children }: { id: string; name: string; count: number; noun: string; onAdd: () => void; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section className="flex h-full w-72 shrink-0 flex-col rounded-xl bg-subtle" aria-label={name}>
      <header className="flex items-center gap-2 px-3 pb-2 pt-3">
        <h2 className="truncate text-[13px] font-semibold">{name}</h2>
        <span className="rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-fg-muted">{count}</span>
        <button
          onClick={onAdd}
          className="ml-auto flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-fg-subtle hover:bg-muted hover:text-fg"
          aria-label={`Add a ${noun} to ${name}`}
          title={`Add a new ${noun} in ${name}`}
        >
          <Plus className="size-3.5" /> New {noun}
        </button>
      </header>
      <div ref={setNodeRef} className={cn("flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto rounded-b-xl px-2 pb-3 transition-colors", isOver && "bg-accent-soft/60")}>
        {children}
        {count === 0 ? <div className="rounded-lg border border-dashed border-border-strong/70 px-3 py-6 text-center text-[12px] text-fg-subtle">Drop cards here</div> : null}
      </div>
    </section>
  );
}

function SortableCard({ card, onOpen, onAddTask }: { card: AnyCard; onOpen: () => void; onAddTask: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && "opacity-40")}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (e.key === "Enter" && !e.defaultPrevented) onOpen();
      }}
    >
      <CardBody card={card} onAddTask={onAddTask} />
    </div>
  );
}

function CardBody({ card, dragging, onAddTask }: { card: AnyCard; dragging?: boolean; onAddTask?: () => void }) {
  const poc = cardPoc(card);
  const project = "type" in card ? card : null;
  const company = "contactName" in card ? card : null;
  return (
    <article
      className={cn(
        "cursor-grab rounded-lg border border-border bg-panel p-3 text-left shadow-xs transition-shadow hover:border-border-strong hover:shadow-sm active:cursor-grabbing",
        dragging && "rotate-1 shadow-lg ring-1 ring-accent/30",
      )}
    >
      {project ? (
        <div className="mb-1.5 flex items-center gap-1.5">
          <Badge className={project.type === "INTERNAL" ? "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" : "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300"}>
            {project.type === "INTERNAL" ? "Internal" : "External"}
          </Badge>
        </div>
      ) : null}
      <h3 className="text-[13px] font-semibold leading-snug">{card.name}</h3>
      <div className="mt-1.5 space-y-1 text-[12px] text-fg-muted">
        {project?.companyName ? (
          <p className="flex items-center gap-1.5 truncate"><Building2 className="size-3 shrink-0 text-fg-subtle" />{project.companyName}</p>
        ) : null}
        {project?.payoutDetails ? (
          <p className="flex items-start gap-1.5"><Wallet className="mt-0.5 size-3 shrink-0 text-fg-subtle" /><span className="line-clamp-2">{project.payoutDetails}</span></p>
        ) : null}
        {company?.contactName ? (
          <p className="flex items-center gap-1.5 truncate"><User className="size-3 shrink-0 text-fg-subtle" />{company.contactName}</p>
        ) : null}
        {company?.projects.length ? (
          <p className="flex items-center gap-1.5"><FolderKanban className="size-3 shrink-0 text-fg-subtle" />{company.projects.length} {company.projects.length === 1 ? "project" : "projects"}</p>
        ) : null}
        {company?.website ? (
          <p className="flex items-center gap-1.5 truncate"><Globe className="size-3 shrink-0 text-fg-subtle" />{company.website.replace(/^https?:\/\//, "")}</p>
        ) : null}
      </div>
      {(project?.description || company?.notes) ? (
        <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-fg-subtle">{project?.description ?? company?.notes}</p>
      ) : null}
      <TaskSummary tasks={card.tasks} />
      <div className="mt-2.5 flex items-center gap-1.5 border-t border-border pt-2 text-[12px]">
        {poc.user ? (
          <>
            <Avatar user={poc.user} size={18} />
            <span className="truncate text-fg-muted">{poc.user.name}</span>
            <span className="ml-auto shrink-0 text-[11px] text-fg-subtle">{poc.stage ? "Stage POC" : "POC"}</span>
          </>
        ) : (
          <span className="text-fg-subtle">No POC</span>
        )}
      </div>
      <button
        type="button"
        // Don't start a drag or open the card when clicking this
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onAddTask?.();
        }}
        className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-border-strong/70 py-1 text-[12px] font-medium text-fg-muted hover:border-accent hover:bg-accent-soft/50 hover:text-accent"
        aria-label={`Add a task to ${card.name}`}
      >
        <Plus className="size-3.5" /> Add task
      </button>
    </article>
  );
}

function TaskSummary({ tasks }: { tasks: AnyCard["tasks"] }) {
  if (!tasks.length) return null;
  const open = tasks.filter((t) => !t.done);
  const overdue = open.filter(isOverdue).length;
  const people = [...new Map(open.filter((t) => t.assignee).map((t) => [t.assignee!.id, t.assignee!])).values()];
  return (
    <div className="mt-2 flex items-center gap-2 text-[12px]">
      <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 tabular-nums", open.length ? "bg-muted text-fg-muted" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300")}>
        <ListChecks className="size-3" />
        {tasks.length - open.length}/{tasks.length}
      </span>
      {overdue ? <span className="font-medium text-red-600 dark:text-red-400">{overdue} overdue</span> : null}
      {people.length ? (
        <span className="ml-auto flex -space-x-1" title={`Open tasks: ${people.map((p) => p.name).join(", ")}`}>
          {people.slice(0, 4).map((p) => <Avatar key={p.id} user={p} size={18} className="ring-2 ring-panel" />)}
        </span>
      ) : null}
    </div>
  );
}
