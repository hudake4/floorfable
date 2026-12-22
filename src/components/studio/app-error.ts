import { UnusablePlanError } from "../../lib/plan/build.ts";
import { DocumentError } from "./document.ts";

export class AppError extends Error {
  override name = "AppError";
}

export function explainToUser(error: unknown): string {
  if (error instanceof AppError || error instanceof DocumentError || error instanceof UnusablePlanError) {
    return error.message;
  }
  console.error(error);
  return "Something went wrong while opening that plan. Try again.";
}
