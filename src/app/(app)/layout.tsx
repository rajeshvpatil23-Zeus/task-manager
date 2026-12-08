import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { boardsFor } from "@/server/auth/access";
import { userOptions } from "@/server/services/users";
import { myOpenTaskCount } from "@/server/services/tasks";
import { Sidebar } from "@/components/layout/sidebar";
import { WorkspaceProvider } from "@/components/layout/workspace-context";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const [org, users, boards, openTasks] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: me.orgId }, select: { name: true } }),
    userOptions(me),
    boardsFor(me),
    myOpenTaskCount(me),
  ]);
  return (
    <WorkspaceProvider value={{ me, users, boards, orgName: org.name }}>
      <div className="flex min-h-screen flex-col lg:flex-row">
        <Sidebar openTasks={openTasks} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </WorkspaceProvider>
  );
}
