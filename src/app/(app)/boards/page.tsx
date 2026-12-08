import { redirect } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { boardsFor } from "@/server/auth/access";
import { BOARD_META } from "@/lib/constants";
import { EmptyState } from "@/components/ui/misc";

export const metadata = { title: "Boards" };

export default async function BoardsHome() {
  const me = await requireUser();
  const boards = await boardsFor(me);
  if (boards[0]) redirect(`/boards/${BOARD_META[boards[0]].slug}`);
  return (
    <div className="p-6">
      <EmptyState
        icon={<LayoutGrid />}
        title="You don't have access to any board yet"
        description="Ask a super admin to give you access to the Companies pipeline or Current projects from the Users page."
      />
    </div>
  );
}
