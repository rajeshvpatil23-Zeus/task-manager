import "server-only";

/**
 * Minimal Slack Web API client for outgoing notifications.
 * Needs SLACK_BOT_TOKEN (xoxb-…) with scopes chat:write, chat:write.public, users:read, users:read.email.
 * Without a token every call is a no-op, so the app works the same with Slack switched off.
 */

const token = () => process.env.SLACK_BOT_TOKEN?.trim() || "";
export const slackEnabled = () => !!token();

type SlackResponse = { ok: boolean; error?: string; [k: string]: unknown };

async function call(method: string, body: Record<string, unknown>): Promise<SlackResponse> {
  const res = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Bearer ${token()}` },
    body: JSON.stringify(body),
  });
  // users.lookupByEmail only accepts form-encoded params; handled separately below
  return (await res.json()) as SlackResponse;
}

/** Escape text for Slack mrkdwn (user-typed names and titles). */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const link = (url: string, label: string) => `<${url}|${esc(label)}>`;

// Slack user ids by email, cached for the life of the server process (misses are cached too)
const idByEmail = new Map<string, { id: string | null; at: number }>();
const CACHE_MS = 60 * 60 * 1000;

export async function slackUserId(email: string): Promise<string | null> {
  const key = email.toLowerCase();
  const hit = idByEmail.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.id;
  const res = await fetch(`https://slack.com/api/users.lookupByEmail?email=${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${token()}` },
  });
  const r = (await res.json()) as SlackResponse & { user?: { id: string } };
  if (!r.ok && r.error !== "users_not_found") throw new Error(`Slack users.lookupByEmail: ${r.error}`);
  const id = r.user?.id ?? null;
  idByEmail.set(key, { id, at: Date.now() });
  return id;
}

export async function postMessage(channel: string, text: string, blocks?: unknown[]) {
  const r = await call("chat.postMessage", { channel, text, blocks, unfurl_links: false, unfurl_media: false });
  if (!r.ok) throw new Error(`Slack chat.postMessage: ${r.error}`);
}

/** DM a person by their Relay email. Returns false when they aren't in the Slack workspace. */
export async function dm(email: string, text: string, blocks?: unknown[]) {
  const id = await slackUserId(email);
  if (!id) return false;
  await postMessage(id, text, blocks); // posting to a user id opens/uses the bot's DM with them
  return true;
}

/** Run a notification without ever failing (or slowing) the user's action. */
export async function safely(what: string, fn: () => Promise<unknown>) {
  if (!slackEnabled()) return;
  try {
    await fn();
  } catch (e) {
    console.error(`[slack] ${what} failed:`, e instanceof Error ? e.message : e);
  }
}
