export const BOARDS = ["COMPANIES", "PROJECTS"] as const;
export type BoardT = (typeof BOARDS)[number];

export const BOARD_META: Record<BoardT, { label: string; slug: string; card: string }> = {
  COMPANIES: { label: "Companies pipeline", slug: "companies", card: "company" },
  PROJECTS: { label: "Current projects", slug: "projects", card: "project" },
};

export const boardFromSlug = (slug: string): BoardT | null =>
  (BOARDS.find((b) => BOARD_META[b].slug === slug) as BoardT | undefined) ?? null;

export const ROLES = ["ADMIN", "MEMBER"] as const;
export const ROLE_LABEL: Record<string, string> = { ADMIN: "Super admin", MEMBER: "Member" };

/** Default columns for a new workspace. Admins can change them later. */
export const DEFAULT_STAGES: Record<BoardT, string[]> = {
  COMPANIES: ["Qualified", "Meeting set", "Cold", "NDA signed", "Completed"],
  PROJECTS: ["Candidate sourcing", "Project started", "Dataset prepared", "Tasks in progress", "Delivered", "Completed", "Payouts completed"],
};
