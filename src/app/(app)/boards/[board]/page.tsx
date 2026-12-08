import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getBoard } from "@/server/services/boards";
import { orNotFound } from "@/server/page-helpers";
import { BOARD_META, boardFromSlug } from "@/lib/constants";
import { BoardView } from "@/components/board/board-view";

export async function generateMetadata({ params }: { params: Promise<{ board: string }> }) {
  const b = boardFromSlug((await params).board);
  return { title: b ? BOARD_META[b].label : "Board" };
}

export default async function BoardPage({ params }: { params: Promise<{ board: string }> }) {
  const board = boardFromSlug((await params).board);
  if (!board) notFound();
  const me = await requireUser();
  const data = await orNotFound(getBoard(me, board));
  return <BoardView data={data} />;
}
