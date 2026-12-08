"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { FolderKanban, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createCardAction,
  deleteCardAction,
  moveCardAction,
  setPocAction,
  setStagePocAction,
  updateCardAction,
} from "@/server/actions/boards";
import { BOARD_META, type BoardT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Label, Select, Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { useWorkspace } from "@/components/layout/workspace-context";
import type { AnyCard } from "./board-view";
import { CardTasks, type DraftTask } from "./card-tasks";

type Stage = { id: string; name: string };
const OTHER = "__other";
type Activity = { id: string; message: string; createdAt: Date; actor: { id: string; name: string } };

/** Add a card (pass `stageId`) or open an existing one (pass `card`). */
export function CardDialog({
  board,
  stages,
  card,
  stageId,
  companyId,
  companyOptions,
  focusTasks,
  onClose,
}: {
  board: BoardT;
  stages: Stage[];
  card?: AnyCard;
  stageId?: string;
  /** Pre-select this pipeline company when adding a project. */
  companyId?: string | null;
  /** Pipeline companies a project can be linked to (empty when the user can't see the pipeline). */
  companyOptions: { id: string; name: string }[];
  /** Jump straight to the "new task" box (from a card's Add task button). */
  focusTasks?: boolean;
  onClose: () => void;
}) {
  const ws = useWorkspace();
  const isAdmin = ws.me.role === "ADMIN";
  const isCompany = board === "COMPANIES";
  const noun = BOARD_META[board].card;
  const c = card as Record<string, unknown> | undefined;
  const str = (k: string) => (c?.[k] as string | null | undefined) ?? "";

  const [f, setF] = React.useState({
    name: str("name"),
    contactName: str("contactName"),
    contactEmail: str("contactEmail"),
    website: str("website"),
    notes: str("notes"),
    companyName: str("companyName"),
    // Company picker: a pipeline company id, "" for none, or OTHER to type a name that isn't in the pipeline
    companyPick: (c?.companyId as string | null) ?? companyId ?? (str("companyName") ? OTHER : ""),
    type: (c?.type as string) ?? "EXTERNAL",
    payoutDetails: str("payoutDetails"),
    description: str("description"),
    stageId: card?.stageId ?? stageId ?? stages[0]?.id ?? "",
    pocId: card ? (card.poc?.id ?? "") : ws.me.id,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const [busy, setBusy] = React.useState(false);

  const [activity, setActivity] = React.useState<Activity[] | null>(null);
  // Refetched whenever the card changes (a task added, a stage moved…) so history stays current.
  // A GET, not a server action, so it never makes your next click wait.
  React.useEffect(() => {
    if (!card) return;
    const ctl = new AbortController();
    fetch(`/api/history/${BOARD_META[board].slug}/${card.id}`, { signal: ctl.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((rows: Activity[] | null) => rows && setActivity(rows.map((a) => ({ ...a, createdAt: new Date(a.createdAt) }))))
      .catch(() => {});
    return () => ctl.abort();
  }, [board, card]);

  const picker = companyOptions.length > 0;
  const linked = !!(c?.companyId as string | null);
  const company = !picker
    ? { companyName: f.companyName } // can't see the pipeline: free text, link left as it is
    : f.companyPick === OTHER
      ? { companyId: null, companyName: f.companyName }
      : f.companyPick
        ? { companyId: f.companyPick, companyName: null }
        : { companyId: null, companyName: null };
  const fields = isCompany
    ? { name: f.name, contactName: f.contactName, contactEmail: f.contactEmail, website: f.website, notes: f.notes }
    : { name: f.name, ...company, type: f.type, payoutDetails: f.payoutDetails, description: f.description };

  const [drafts, setDrafts] = React.useState<DraftTask[]>([]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (!card) {
        const r = await createCardAction(board, { ...fields, stageId: f.stageId, pocId: isAdmin ? f.pocId : null, tasks: drafts });
        if (!r.ok) return void toast.error(r.error);
        toast.success(drafts.length ? `${f.name} added with ${drafts.length} ${drafts.length === 1 ? "task" : "tasks"}` : `${f.name} added`);
      } else {
        const r = await updateCardAction(board, card.id, fields);
        if (!r.ok) return void toast.error(r.error);
        if (isAdmin && f.pocId !== (card.poc?.id ?? "")) {
          const p = await setPocAction(board, card.id, f.pocId || null);
          if (!p.ok) return void toast.error(p.error);
        }
        if (f.stageId !== card.stageId) {
          const m = await moveCardAction(board, card.id, f.stageId, null);
          if (!m.ok) return void toast.error(m.error);
        }
        toast.success("Saved");
      }
      onClose(); // the actions' revalidatePath already sent back the fresh board
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!card || !confirm(`Delete "${card.name}"? This can't be undone.`)) return;
    const r = await deleteCardAction(board, card.id);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${card.name} deleted`);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={card ? card.name : `Add ${noun}`} description={card ? undefined : `You'll be the POC${isAdmin ? " unless you pick someone else" : ""}.`} className="top-[6vh] max-w-xl">
        <form onSubmit={save} className="max-h-[78vh] space-y-3 overflow-y-auto p-5">
          <Field label={isCompany ? "Company name" : "Project name"}>
            <Input value={f.name} onChange={set("name")} required maxLength={120} autoFocus={!card} />
          </Field>

          {isCompany ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contact person"><Input value={f.contactName} onChange={set("contactName")} maxLength={120} /></Field>
                <Field label="Contact email"><Input type="email" value={f.contactEmail} onChange={set("contactEmail")} /></Field>
              </div>
              <Field label="Website"><Input value={f.website} onChange={set("website")} placeholder="example.com" maxLength={300} /></Field>
              <Field label="Notes"><Textarea value={f.notes} onChange={set("notes")} rows={3} maxLength={5000} placeholder="Where things stand, next step…" /></Field>
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {picker ? (
                  <Field label="Company">
                    <Select value={f.companyPick} onChange={set("companyPick")}>
                      <option value="">No company</option>
                      <optgroup label="From the companies pipeline">
                        {companyOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </optgroup>
                      <option value={OTHER}>Other (not in the pipeline)…</option>
                    </Select>
                  </Field>
                ) : (
                  <Field label="Company name" hint={linked ? "Linked to a company in the pipeline." : undefined}>
                    <Input value={f.companyName} onChange={set("companyName")} maxLength={120} disabled={linked} />
                  </Field>
                )}
                <div>
                  <Label>Internal or external</Label>
                  <div className="flex h-8 rounded-md border border-border bg-subtle p-0.5">
                    {(["INTERNAL", "EXTERNAL"] as const).map((t) => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => setF((p) => ({ ...p, type: t }))}
                        className={cn("flex-1 rounded text-[12px] font-medium", f.type === t ? "bg-panel shadow-sm" : "text-fg-muted")}
                        aria-pressed={f.type === t}
                      >
                        {t === "INTERNAL" ? "Internal" : "External"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {picker && f.companyPick === OTHER ? (
                <Field label="Company name" hint="Tip: add the company to the pipeline first if you want to track it there too.">
                  <Input value={f.companyName} onChange={set("companyName")} maxLength={120} required autoFocus />
                </Field>
              ) : null}
              <Field label="Payout details"><Textarea value={f.payoutDetails} onChange={set("payoutDetails")} rows={2} maxLength={1000} placeholder="e.g. ₹800 per task, paid weekly to 40 annotators" /></Field>
              <Field label="Project description"><Textarea value={f.description} onChange={set("description")} rows={3} maxLength={5000} /></Field>
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Stage">
              <Select value={f.stageId} onChange={set("stageId")}>
                {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="POC" hint={isAdmin ? undefined : "Only a super admin can change the POC."}>
              {isAdmin ? (
                <Select value={f.pocId} onChange={set("pocId")}>
                  <option value="">No POC</option>
                  {ws.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              ) : (
                <div className="flex h-8 items-center gap-2 text-[13px]">
                  {card ? (card.poc ? <><Avatar user={card.poc} size={20} />{card.poc.name}</> : <span className="text-fg-subtle">No POC</span>) : <><Avatar user={ws.me} size={20} />{ws.me.name} (you)</>}
                </div>
              )}
            </Field>
          </div>

          {card ? (
            <CardTasks board={board} cardId={card.id} tasks={card.tasks} defaultAssignee={card.poc?.id ?? ws.me.id} autoFocus={focusTasks} />
          ) : (
            <CardTasks board={board} cardId={null} tasks={[]} defaultAssignee={(isAdmin && f.pocId) || ws.me.id} drafts={drafts} onDrafts={setDrafts} />
          )}

          {card && "stagePocs" in card ? <StagePocs project={card} stages={stages} /> : null}
          {card && "projects" in card && ws.boards.includes("PROJECTS") ? <CompanyProjects company={card} /> : null}

          {card ? (
            <div>
              <Label>History</Label>
              <ul className="space-y-1.5 text-[12px]">
                {activity === null ? <li className="text-fg-subtle">Loading…</li> : null}
                {activity?.length === 0 ? <li className="text-fg-subtle">No history yet.</li> : null}
                {activity?.map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <Avatar user={a.actor} size={16} className="mt-0.5" />
                    <span className="min-w-0 flex-1 text-fg-muted">
                      <span className="font-medium text-fg">{a.actor.name}</span> {a.message}
                      <span className="text-fg-subtle" suppressHydrationWarning> · {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex items-center gap-2 border-t border-border pt-3">
            {card ? (
              <Button type="button" variant="ghost" className="text-danger hover:text-danger" onClick={remove}>
                <Trash2 /> Delete
              </Button>
            ) : null}
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : card ? "Save" : `Add ${noun}`}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Per-stage POCs on a project. Admins pick them; everyone else sees who's responsible. */
function StagePocs({ project, stages }: { project: Extract<AnyCard, { stagePocs: unknown }>; stages: Stage[] }) {
  const ws = useWorkspace();
  const isAdmin = ws.me.role === "ADMIN";
  const [map, setMap] = React.useState<Record<string, string>>(() => Object.fromEntries(project.stagePocs.map((s) => [s.stageId, s.user.id])));
  const setFor = async (stageId: string, userId: string) => {
    const prev = map;
    setMap({ ...map, [stageId]: userId });
    const r = await setStagePocAction(project.id, stageId, userId || null);
    if (!r.ok) {
      setMap(prev);
      return toast.error(r.error);
    }
  };
  const assigned = stages.filter((s) => map[s.id]);
  if (!isAdmin && !assigned.length) return null;
  return (
    <div>
      <Label>POC for each stage</Label>
      <p className="mb-2 text-[12px] text-fg-subtle">{isAdmin ? "Different people can own different stages. Empty stages use the project POC." : "Stages without a POC are handled by the project POC."}</p>
      <div className="divide-y divide-border rounded-lg border border-border">
        {(isAdmin ? stages : assigned).map((s) => (
          <div key={s.id} className={cn("flex items-center gap-3 px-3 py-1.5 text-[13px]", s.id === project.stageId && "bg-accent-soft/50")}>
            <span className="min-w-0 flex-1 truncate">
              {s.name}
              {s.id === project.stageId ? <span className="ml-1.5 text-[11px] text-accent">current</span> : null}
            </span>
            {isAdmin ? (
              <Select value={map[s.id] ?? ""} onChange={(e) => setFor(s.id, e.target.value)} className="h-7 w-44" aria-label={`POC for ${s.name}`}>
                <option value="">Project POC</option>
                {ws.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            ) : (
              <span className="text-fg-muted">{ws.users.find((u) => u.id === map[s.id])?.name}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** On a company card: its projects, and a shortcut to add one already linked to this company. */
function CompanyProjects({ company }: { company: Extract<AnyCard, { projects: unknown }> }) {
  const router = useRouter();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <Label className="mb-0">Projects with this company</Label>
        <Button type="button" size="sm" variant="secondary" onClick={() => router.push(`/boards/projects?newFor=${company.id}`)}>
          <Plus /> Add project for this company
        </Button>
      </div>
      {company.projects.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border text-[13px]">
          {company.projects.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-1.5">
              <FolderKanban className="size-3.5 shrink-0 text-fg-subtle" />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="shrink-0 rounded bg-muted px-1.5 text-[11px] text-fg-muted">{p.stage.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-fg-subtle">No projects yet.</p>
      )}
    </div>
  );
}
