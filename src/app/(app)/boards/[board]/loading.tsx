import { Skeleton } from "@/components/ui/skeleton";

/** Shown instantly when you open or switch a board, until its cards arrive. */
export default function BoardLoading() {
  const cards = [3, 2, 1, 2, 0];
  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col lg:h-screen" aria-busy="true" aria-label="Loading board">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3 sm:px-6">
        <Skeleton className="h-8 w-72 rounded-lg" />
        <Skeleton className="h-4 w-20" />
        <div className="ml-auto flex gap-2">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>
      <div className="flex flex-1 gap-3 overflow-hidden p-4 sm:px-6">
        {cards.map((n, i) => (
          <section key={i} className="flex w-72 shrink-0 flex-col gap-2 rounded-xl bg-subtle p-2">
            <Skeleton className="mx-1 mb-1 mt-1 h-4 w-28" />
            {Array.from({ length: n }).map((_, j) => (
              <div key={j} className="space-y-2 rounded-lg border border-border bg-panel p-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
