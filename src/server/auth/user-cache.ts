import type { SessionUser } from "./session";

// Every request needs "who is this?"; remembering the answer briefly saves a database trip per click.
// Changes on the Users page call forgetUser() so they apply at once on this server; other server
// instances pick them up within USER_TTL_MS.
export const USER_TTL_MS = 30_000;
export const recentUsers = new Map<string, { user: SessionUser | null; at: number }>();

export function forgetUser(userId?: string) {
  if (userId) recentUsers.delete(userId);
  else recentUsers.clear();
}
