import * as React from "react";
import Link from "next/link";
import { cn, initials } from "@/lib/utils";

const AVATAR_COLORS = ["bg-indigo-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-sky-500", "bg-violet-500", "bg-teal-500", "bg-orange-500"];
function colorFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function Avatar({ user, size = 24, className }: { user: { id: string; name: string; avatarUrl?: string | null }; size?: number; className?: string }) {
  const style = { width: size, height: size, fontSize: Math.max(9, size * 0.4) };
  if (user.avatarUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.avatarUrl} alt={user.name} title={user.name} style={style} className={cn("shrink-0 rounded-full object-cover", className)} />;
  return (
    <span title={user.name} style={style} className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white", colorFor(user.id), className)}>
      {initials(user.name)}
    </span>
  );
}

export function AvatarStack({ users, max = 4, size = 22 }: { users: { id: string; name: string; avatarUrl?: string | null }[]; max?: number; size?: number }) {
  return (
    <div className="flex -space-x-1.5">
      {users.slice(0, max).map((u) => (
        <Avatar key={u.id} user={u} size={size} className="ring-2 ring-panel" />
      ))}
      {users.length > max ? (
        <span style={{ width: size, height: size }} className="inline-flex items-center justify-center rounded-full bg-muted text-[10px] font-medium text-fg-muted ring-2 ring-panel">
          +{users.length - max}
        </span>
      ) : null}
    </div>
  );
}

export function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium", className)}>{children}</span>;
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function EmptyState({ icon, title, description, action, className }: { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-6 py-12 text-center", className)}>
      {icon ? <div className="mb-3 text-fg-subtle [&_svg]:size-6">{icon}</div> : null}
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] text-fg-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, breadcrumbs }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; breadcrumbs?: { label: string; href?: string }[] }) {
  return (
    <div className={title || subtitle || actions ? "mb-6" : "mb-3"}>
      {breadcrumbs?.length ? (
        <nav className="mb-2 flex items-center gap-1.5 text-xs text-fg-subtle">
          {breadcrumbs.map((b, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span>/</span>}
              {b.href ? <Link href={b.href} className="hover:text-fg">{b.label}</Link> : <span>{b.label}</span>}
            </React.Fragment>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {title ? <h1 className="text-xl font-semibold tracking-tight">{title}</h1> : null}
          {subtitle ? <div className="mt-1 text-[13px] text-fg-muted">{subtitle}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

export function Section({ title, actions, children, className }: { title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-border bg-panel", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, tone, href }: { label: string; value: React.ReactNode; tone?: "danger" | "warn" | "ok"; href?: string }) {
  const body = (
    <>
      <div className="text-xs text-fg-muted">{label}</div>
      <div className={cn("mt-1 text-2xl font-semibold tabular-nums tracking-tight", tone === "danger" && "text-red-600 dark:text-red-400", tone === "warn" && "text-orange-600 dark:text-orange-400", tone === "ok" && "text-emerald-600 dark:text-emerald-400")}>{value}</div>
    </>
  );
  const cls = "block rounded-xl border border-border bg-panel px-4 py-3";
  return href ? <Link href={href} className={cn(cls, "transition-colors hover:border-border-strong")}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function Tabs({ tabs, active }: { tabs: { key: string; label: React.ReactNode; href: string; count?: number }[]; active: string }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          className={cn(
            "-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-medium transition-colors",
            active === t.key ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg",
          )}
        >
          {t.label}
          {t.count !== undefined ? <span className="rounded bg-muted px-1.5 text-[11px] tabular-nums text-fg-muted">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}
