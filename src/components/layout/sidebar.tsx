"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { Building2, FolderKanban, KeyRound, ListChecks, LogOut, Menu, Moon, Sun, Users, X } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { logoutAction } from "@/server/actions/auth";
import { resetPasswordAction } from "@/server/actions/users";
import { BOARD_META, ROLE_LABEL } from "@/lib/constants";
import { useWorkspace } from "./workspace-context";

const BOARD_ICON = { COMPANIES: Building2, PROJECTS: FolderKanban } as const;

export function Sidebar({ openTasks }: { openTasks: number }) {
  const ws = useWorkspace();
  const path = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  React.useEffect(() => setMobileOpen(false), [path]);

  const nav: { href: string; label: string; icon: typeof Users; count?: number }[] = [
    ...ws.boards.map((b) => ({ href: `/boards/${BOARD_META[b].slug}`, label: BOARD_META[b].label, icon: BOARD_ICON[b] })),
    ...(ws.boards.length ? [{ href: "/my-tasks", label: "My tasks", icon: ListChecks, count: openTasks }] : []),
    ...(ws.me.role === "ADMIN" ? [{ href: "/users", label: "Users", icon: Users }] : []),
  ];

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-3 pb-3 pt-3">
        <div className="flex size-6 items-center justify-center rounded-md bg-accent text-[11px] font-bold text-white">R</div>
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">{ws.orgName}</div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
        {ws.boards.length ? <p className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Boards</p> : null}
        {nav.map((n, i) => {
          const active = path === n.href || path.startsWith(n.href + "/");
          return (
            <React.Fragment key={n.href}>
              {n.href === "/users" && i > 0 ? <p className="px-2 pb-1 pt-4 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Admin</p> : null}
              <Link
                href={n.href}
                prefetch // pages load in the background; with staleTimes a click shows them at once
                className={cn(
                  "group flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors",
                  active ? "bg-muted text-fg" : "text-fg-muted hover:bg-muted/60 hover:text-fg",
                )}
              >
                <n.icon className={cn("size-4", active ? "text-accent" : "text-fg-subtle group-hover:text-fg-muted")} />
                {n.label}
                {n.count ? <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-white">{n.count}</span> : null}
              </Link>
            </React.Fragment>
          );
        })}
      </nav>
      <div className="border-t border-border p-2">
        <UserMenu />
      </div>
    </div>
  );

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 border-r border-border bg-subtle lg:block">{content}</aside>
      <div className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-border bg-panel px-3 lg:hidden">
        <button onClick={() => setMobileOpen(true)} className="rounded p-1.5 hover:bg-muted" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        <span className="text-sm font-semibold">{ws.orgName}</span>
      </div>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-border bg-subtle shadow-xl">
            <button onClick={() => setMobileOpen(false)} className="absolute right-2 top-2.5 rounded p-1 hover:bg-muted" aria-label="Close menu">
              <X className="size-4" />
            </button>
            {content}
          </aside>
        </div>
      ) : null}
    </>
  );
}

function UserMenu() {
  const ws = useWorkspace();
  const { resolvedTheme, setTheme } = useTheme();
  const [pwOpen, setPwOpen] = React.useState(false);
  return (
    <>
      <Dropdown>
        <DropdownTrigger className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-muted">
          <Avatar user={ws.me} size={26} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{ws.me.name}</span>
            <span className="block truncate text-[11px] text-fg-subtle">{ROLE_LABEL[ws.me.role]}</span>
          </span>
        </DropdownTrigger>
        <DropdownContent side="top" className="w-56">
          <DropdownItem onSelect={() => setPwOpen(true)}>
            <KeyRound className="size-3.5" />
            Change password
          </DropdownItem>
          <DropdownItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            {resolvedTheme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
          </DropdownItem>
          <DropdownSeparator />
          <DropdownItem onSelect={() => logoutAction()} className="text-danger">
            <LogOut className="size-3.5" />
            Sign out
          </DropdownItem>
        </DropdownContent>
      </Dropdown>
      <PasswordDialog open={pwOpen} onOpenChange={setPwOpen} userId={ws.me.id} />
    </>
  );
}

function PasswordDialog({ open, onOpenChange, userId }: { open: boolean; onOpenChange: (o: boolean) => void; userId: string }) {
  const [cur, setCur] = React.useState("");
  const [a, setA] = React.useState("");
  const [b, setB] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Change password" className="max-w-sm">
        <form
          className="space-y-3 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (a !== b) return toast.error("New passwords don't match.");
            setBusy(true);
            const r = await resetPasswordAction(userId, a, cur);
            setBusy(false);
            if (!r.ok) return toast.error(r.error);
            toast.success("Password changed");
            setCur("");
            setA("");
            setB("");
            onOpenChange(false);
          }}
        >
          <Field label="Current password"><Input type="password" value={cur} onChange={(e) => setCur(e.target.value)} required autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 8 characters"><Input type="password" value={a} onChange={(e) => setA(e.target.value)} minLength={8} required autoComplete="new-password" /></Field>
          <Field label="Confirm new password"><Input type="password" value={b} onChange={(e) => setB(e.target.value)} minLength={8} required autoComplete="new-password" /></Field>
          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
