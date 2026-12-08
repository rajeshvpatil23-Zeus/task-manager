import Link from "next/link";
export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center">
      <p className="text-sm font-medium">Not found</p>
      <p className="text-[13px] text-fg-muted">This page doesn’t exist, or you don’t have access to it.</p>
      <Link href="/" className="mt-2 text-[13px] text-accent hover:underline">Back to boards</Link>
    </div>
  );
}
