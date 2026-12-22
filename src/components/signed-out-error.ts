import { AppError } from "./app-error.ts";

export class SignedOutError extends AppError {
  override name = "SignedOutError";
}
