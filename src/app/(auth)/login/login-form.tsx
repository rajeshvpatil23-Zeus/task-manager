"use client";
import { useActionState, useEffect } from "react";
import { loginAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(loginAction, null);
  // Signed in: do a full page load so the new session cookie is used everywhere
  useEffect(() => {
    if (state?.redirectTo) window.location.replace(state.redirectTo);
  }, [state]);
  const going = pending || !!state?.redirectTo;
  return (
    <form action={action} className="mt-6 space-y-3">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required autoFocus className="h-9" />
      </Field>
      <Field label="Password">
        <Input name="password" type="password" autoComplete="current-password" required className="h-9" />
      </Field>
      {state?.error ? <p className="text-[13px] text-danger">{state.error}</p> : null}
      <Button type="submit" size="lg" className="w-full" disabled={going}>
        {going ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
