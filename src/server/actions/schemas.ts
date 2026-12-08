import { z } from "zod";
import { BOARDS, ROLES } from "@/lib/constants";

export const id = z.string().min(1).max(64);
export const optId = z.string().max(64).nullish().transform((v) => v || null);
export const board = z.enum(BOARDS);
const text = (max: number) => z.string().max(max).nullish().transform((v) => v?.trim() || null);

export const companySchema = z.object({
  name: z.string().trim().min(1, "Company name is required.").max(120),
  contactName: text(120),
  contactEmail: z.string().trim().email("Contact email isn't valid.").or(z.literal("")).nullish().transform((v) => v || null),
  website: text(300),
  notes: text(5000),
});

export const projectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required.").max(120),
  // "" or null unlinks, an id links, omitted leaves the link unchanged
  companyId: z.union([z.literal(""), z.string().max(64)]).nullish().transform((v) => (v === "" ? null : v)),
  companyName: text(120),
  type: z.enum(["INTERNAL", "EXTERNAL"]),
  payoutDetails: text(1000),
  description: text(5000),
});

export const stageName = z.string().trim().min(1, "Column name is required.").max(40);

export const userSchema = z.object({
  name: z.string().trim().min(2, "Name is required.").max(120),
  email: z.string().trim().email("Invalid email."),
  role: z.enum(ROLES),
  password: z.string().max(200).nullish(),
  boards: z.array(board).optional(),
  /** New member sees only the cards they're POC of / have tasks on. */
  ownOnly: z.boolean().optional(),
});

export const dayOrNull = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date.")
  .or(z.literal(""))
  .nullish()
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null));

export const taskSchema = z.object({
  title: z.string().trim().min(1, "Write what needs to be done.").max(200),
  assigneeId: optId,
  dueDate: dayOrNull,
});
