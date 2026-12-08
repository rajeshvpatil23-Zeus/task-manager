import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { getActivity } from "@/server/services/boards";
import { boardFromSlug } from "@/lib/constants";
import { AppError } from "@/server/errors";

/**
 * A card's history. A plain GET (not a server action) because Next runs server actions one at a time:
 * loading history that way made the next click (e.g. adding a task) wait behind it.
 */
export async function GET(_: Request, { params }: { params: Promise<{ board: string; id: string }> }) {
  const { board: slug, id } = await params;
  const board = boardFromSlug(slug);
  const u = await getCurrentUser();
  if (!u) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!board) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    return NextResponse.json(await getActivity(u, board, id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: 404 });
    throw e;
  }
}
