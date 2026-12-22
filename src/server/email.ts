import { promisify } from "node:util";

import { isProduction } from "./env.ts";

type Email = { to: string; subject: string; text: string };

const print = promisify((text: string, onDone: (error?: Error | null) => void): void => {
  process.stdout.write(text, onDone);
});

export function canSendEmail(): boolean {
  return !isProduction();
}

export async function sendEmail(email: Email): Promise<void> {
  if (!canSendEmail()) {
    throw new Error(`"${email.subject}" wasn't sent: no email service is set up in src/server/email.ts.`);
  }
  await print(`\nEmail to ${email.to}: ${email.subject}\n${email.text}\n`);
}
