"use client";
import * as React from "react";
import type { BoardT } from "@/lib/constants";

export type WsUser = { id: string; name: string };
export type WsMe = { id: string; name: string; email: string; role: "ADMIN" | "MEMBER" };
export type Workspace = { me: WsMe; users: WsUser[]; boards: BoardT[]; orgName: string };

const Ctx = React.createContext<Workspace | null>(null);

export function WorkspaceProvider({ value, children }: { value: Workspace; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace() {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return v;
}
