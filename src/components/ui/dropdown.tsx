"use client";
import * as React from "react";
import * as M from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dropdown = M.Root;
export const DropdownTrigger = M.Trigger;

export function DropdownContent({ className, align = "start", ...props }: React.ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={4}
        className={cn("z-50 min-w-44 max-h-80 overflow-y-auto rounded-lg border border-border bg-panel p-1 text-[13px] shadow-xl", className)}
        {...props}
      />
    </M.Portal>
  );
}

export function DropdownItem({ className, selected, children, ...props }: React.ComponentProps<typeof M.Item> & { selected?: boolean }) {
  return (
    <M.Item
      className={cn(
        "flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 outline-none data-[highlighted]:bg-muted data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
      {selected ? <Check className="ml-auto size-3.5 text-fg-muted" /> : null}
    </M.Item>
  );
}

export const DropdownSeparator = () => <M.Separator className="my-1 h-px bg-border" />;
export const DropdownLabel = ({ children }: { children: React.ReactNode }) => (
  <M.Label className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{children}</M.Label>
);
