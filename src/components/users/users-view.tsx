"use client";
import * as React from "react";
import { formatDistanceToNow } from "date-fns";
import { Check, MoreHorizontal, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createUserAction, resetPasswordAction, setBoardAccessAction, setUserActiveAction, updateUserAction } from "@/server/actions/users";
import { BOARDS, BOARD_META, ROLE_LABEL, type BoardT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Avatar, Badge } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Field, Input, Label, Select } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { useWorkspace } from "@/components/layout/workspace-context";

type Level = "NONE" | "OWN" | "ALL";
const plural = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);

type Row = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "MEMBER";
  isActive: boolean;
  lastLoginAt: Date | null;
  boardAccess: { board: BoardT; scope: "ALL" | "OWN" }[];
  _count: { companiesPoc: number; projectsPoc: number };
};

export function UsersView({ users }: { users: Row[] }) {
  const ws = useWorkspace();
  const [dialog, setDialog] = React.useState<{ mode: "new" } | { mode: "edit"; user: Row } | { mode: "password"; user: Row } | null>(null);
  // Optimistic board access so the dropdowns respond instantly
  const [pending, setPending] = React.useState<Record<string, Level>>({});

  const setLevel = async (u: Row, b: BoardT, level: Level) => {
    const key = `${u.id}:${b}`;
    setPending((p) => ({ ...p, [key]: level }));
    const r = await setBoardAccessAction(u.id, b, level);
    if (!r.ok) toast.error(r.error);
    else
      toast.success(
        level === "NONE"
          ? `${u.name} no longer has ${BOARD_META[b].label}`
          : `${u.name} now sees ${level === "ALL" ? "every card" : "only their own cards"} on ${BOARD_META[b].label}`,
      );
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== key)));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Users</h1>
          <p className="mt-1 text-[13px] text-fg-muted">
            Choose who can open each board. <b className="font-medium text-fg">Their cards</b> means they see only companies or projects where they&rsquo;re the POC or have a task. Super admins see everything.
          </p>
        </div>
        <Button onClick={() => setDialog({ mode: "new" })}><UserPlus /> Add user</Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-panel">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[12px] text-fg-muted">
              <th className="px-4 py-2.5 font-medium">Person</th>
              {BOARDS.map((b) => <th key={b} className="px-3 py-2.5 text-center font-medium">{BOARD_META[b].label}</th>)}
              <th className="px-3 py-2.5 font-medium">POC of</th>
              <th className="px-3 py-2.5 font-medium">Last sign-in</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={cn("border-b border-border last:border-0", !u.isActive && "opacity-55")}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar user={u} size={28} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium">
                        {u.name}
                        {u.id === ws.me.id ? <span className="text-[11px] font-normal text-fg-subtle">(you)</span> : null}
                        {u.role === "ADMIN" ? <Badge className="bg-accent-soft text-accent">{ROLE_LABEL.ADMIN}</Badge> : null}
                        {!u.isActive ? <Badge className="bg-muted text-fg-muted">Deactivated</Badge> : null}
                      </div>
                      <div className="truncate text-[12px] text-fg-subtle">{u.email}</div>
                    </div>
                  </div>
                </td>
                {BOARDS.map((b) => {
                  if (u.role === "ADMIN") return <td key={b} className="px-3 text-center text-[12px] text-fg-subtle">Always</td>;
                  const key = `${u.id}:${b}`;
                  const level: Level = pending[key] ?? u.boardAccess.find((a) => a.board === b)?.scope ?? "NONE";
                  return (
                    <td key={b} className="px-3 text-center">
                      <Select
                        value={level}
                        onChange={(e) => setLevel(u, b, e.target.value as Level)}
                        disabled={!u.isActive || key in pending}
                        aria-label={`${u.name}: ${BOARD_META[b].label}`}
                        className={cn("mx-auto h-7 w-32 text-[12px]", level === "NONE" && "text-fg-subtle")}
                      >
                        <option value="NONE">No access</option>
                        <option value="OWN">Their cards</option>
                        <option value="ALL">All cards</option>
                      </Select>
                    </td>
                  );
                })}
                <td className="px-3 text-[12px] text-fg-muted">
                  {u._count.companiesPoc + u._count.projectsPoc === 0
                    ? "—"
                    : [plural(u._count.companiesPoc, "company", "companies"), plural(u._count.projectsPoc, "project", "projects")].filter(Boolean).join(", ")}
                </td>
                <td className="px-3 text-[12px] text-fg-muted" suppressHydrationWarning>
                  {u.lastLoginAt ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true }) : "Never"}
                </td>
                <td className="pr-2">
                  <Dropdown>
                    <DropdownTrigger className="rounded p-1.5 text-fg-subtle hover:bg-muted hover:text-fg" aria-label={`Actions for ${u.name}`}>
                      <MoreHorizontal className="size-4" />
                    </DropdownTrigger>
                    <DropdownContent align="end">
                      <DropdownItem onSelect={() => setDialog({ mode: "edit", user: u })}>Edit details</DropdownItem>
                      {u.id !== ws.me.id ? <DropdownItem onSelect={() => setDialog({ mode: "password", user: u })}>Set new password</DropdownItem> : null}
                      {u.id !== ws.me.id ? (
                        <DropdownItem
                          className={u.isActive ? "text-danger" : undefined}
                          onSelect={async () => {
                            if (u.isActive && !confirm(`Deactivate ${u.name}? They won't be able to sign in.`)) return;
                            const r = await setUserActiveAction(u.id, !u.isActive);
                            if (!r.ok) return toast.error(r.error);
                            toast.success(u.isActive ? `${u.name} deactivated` : `${u.name} reactivated`);
                          }}
                        >
                          {u.isActive ? "Deactivate" : "Reactivate"}
                        </DropdownItem>
                      ) : null}
                    </DropdownContent>
                  </Dropdown>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dialog?.mode === "new" ? <UserDialog onClose={() => setDialog(null)} /> : null}
      {dialog?.mode === "edit" ? <UserDialog user={dialog.user} onClose={() => setDialog(null)} /> : null}
      {dialog?.mode === "password" ? <PasswordDialog user={dialog.user} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

function UserDialog({ user, onClose }: { user?: Row; onClose: () => void }) {
  const [f, setF] = React.useState({ name: user?.name ?? "", email: user?.email ?? "", role: user?.role ?? "MEMBER", password: "" });
  const [boards, setBoards] = React.useState<BoardT[]>([]);
  const [ownOnly, setOwnOnly] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={user ? `Edit ${user.name}` : "Add user"} className="max-w-md">
        <form
          className="space-y-3 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = user ? await updateUserAction(user.id, f) : await createUserAction({ ...f, boards, ownOnly });
            setBusy(false);
            if (!r.ok) return toast.error(r.error);
            toast.success(user ? "Saved" : `${f.name} added. Share their email and password with them.`);
            onClose();
          }}
        >
          <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} autoFocus /></Field>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          <Field label="Role" hint={f.role === "ADMIN" ? "Sees every board and manages users, columns and POCs." : "Sees only the boards you give them access to."}>
            <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Row["role"] })}>
              <option value="MEMBER">Member</option>
              <option value="ADMIN">Super admin</option>
            </Select>
          </Field>
          {!user ? (
            <>
              <Field label="Starting password" hint="At least 8 characters. They can change it after signing in.">
                <Input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} autoComplete="off" />
              </Field>
              {f.role === "MEMBER" ? (
                <div>
                  <Label>Board access</Label>
                  <div className="space-y-1.5">
                    {BOARDS.map((b) => {
                      const on = boards.includes(b);
                      return (
                        <button
                          type="button"
                          key={b}
                          onClick={() => setBoards(on ? boards.filter((x) => x !== b) : [...boards, b])}
                          className={cn("flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-[13px]", on ? "border-accent bg-accent-soft" : "border-border hover:bg-subtle")}
                          aria-pressed={on}
                        >
                          <span className={cn("flex size-4 items-center justify-center rounded border", on ? "border-accent bg-accent text-white" : "border-border-strong")}>
                            {on ? <Check className="size-3" /> : null}
                          </span>
                          {BOARD_META[b].label}
                        </button>
                      );
                    })}
                  </div>
                  {boards.length ? (
                    <label className="mt-2 flex items-start gap-2 text-[13px]">
                      <input type="checkbox" checked={ownOnly} onChange={(e) => setOwnOnly(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
                      <span>
                        Only show cards they&rsquo;re POC of or have a task on
                        <span className="block text-[12px] text-fg-subtle">Otherwise they see every card on these boards.</span>
                      </span>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : user ? "Save" : "Add user"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ user, onClose }: { user: Row; onClose: () => void }) {
  const [pw, setPw] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`New password for ${user.name}`} className="max-w-sm">
        <form
          className="space-y-3 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = await resetPasswordAction(user.id, pw);
            setBusy(false);
            if (!r.ok) return toast.error(r.error);
            toast.success("Password updated. Share it with them securely.");
            onClose();
          }}
        >
          <Field label="New password" hint="At least 8 characters."><Input type="text" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoFocus autoComplete="off" /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Set password"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
