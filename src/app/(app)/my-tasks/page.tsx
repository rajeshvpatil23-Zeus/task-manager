import { requireUser } from "@/server/auth/session";
import { myTasks } from "@/server/services/tasks";
import { MyTasksView } from "@/components/tasks/my-tasks-view";

export const metadata = { title: "My tasks" };

export default async function MyTasksPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const me = await requireUser();
  const showDone = (await searchParams).done === "1";
  return <MyTasksView tasks={await myTasks(me, { includeDone: showDone })} showDone={showDone} />;
}
