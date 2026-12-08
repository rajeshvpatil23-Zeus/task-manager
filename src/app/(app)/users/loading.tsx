import { Skeleton } from "@/components/ui/skeleton";

export default function UsersLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6" aria-busy="true" aria-label="Loading users">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="mt-2 h-4 w-96" />
      <div className="mt-6 divide-y divide-border rounded-xl border border-border bg-panel">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="size-7 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-7 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}
