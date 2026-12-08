"use client";
import { Button } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const notFound = /not found/i.test(error.message);
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-center">
      <p className="text-sm font-medium">{notFound ? "Not found" : "Something went wrong"}</p>
      <p className="max-w-md text-[13px] text-fg-muted">{notFound ? "This item doesn’t exist or you don’t have access to it." : "An unexpected error occurred. Try again, and contact an admin if it keeps happening."}</p>
      <Button variant="secondary" className="mt-2" onClick={reset}>Try again</Button>
    </div>
  );
}
