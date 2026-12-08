import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { listUsers } from "@/server/services/users";
import { UsersView } from "@/components/users/users-view";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireUser();
  if (me.role !== "ADMIN") notFound();
  return <UsersView users={await listUsers(me)} />;
}
