export class AppError extends Error {
  constructor(
    public code: "FORBIDDEN" | "NOT_FOUND" | "VALIDATION" | "CONFLICT",
    message: string,
  ) {
    super(message);
  }
}
export const forbidden = (msg = "You don't have permission to do that.") => new AppError("FORBIDDEN", msg);
export const notFound = (what = "Record") => new AppError("NOT_FOUND", `${what} not found.`);
export const invalid = (msg: string) => new AppError("VALIDATION", msg);
