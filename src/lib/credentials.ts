import { z } from "zod";

const email = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(254, "That email address is too long."));

/** What someone types to sign in or create an account. */
export const signIn = z.object({
  email,
  password: z.string({ error: "Enter your password." }).min(1, "Enter your password.").max(200, "That password is too long."),
});

/** A new password has to be a decent one. Signing in only checks it against the stored one. */
export const signUp = z.object({
  email,
  password: z.string({ error: "Choose a password." }).min(8, "Use a password of at least 8 characters.").max(200, "That password is too long."),
});
