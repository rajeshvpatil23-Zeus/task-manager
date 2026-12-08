import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { next } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-accent text-xs font-bold text-white">R</div>
          <span className="text-base font-semibold">Relay</span>
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Sign in to your workspace</h1>
        <p className="mt-1 text-[13px] text-fg-muted">Your company pipeline and project boards.</p>
        <LoginForm next={next} />
        {process.env.NODE_ENV !== "production" ? (
          <div className="mt-6 rounded-lg border border-dashed border-border p-3 text-xs text-fg-muted">
            <p className="mb-1 font-medium text-fg">Demo accounts (password: Password123!)</p>
            <p>aditi@northstar.dev — Admin</p>
            <p>vikram@northstar.dev — Member (both boards)</p>
            <p>arjun@northstar.dev — Member (companies only)</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
