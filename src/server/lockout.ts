type Failures = { count: number; since: number };

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;
const CROWDED = 10_000;
const failures = new Map<string, Failures>();

export function lockedOut(email: string, now = Date.now()): boolean {
  const record = failures.get(email);
  return record !== undefined && isRecent(record, now) && record.count >= MAX_FAILURES;
}

export function recordFailure(email: string, now = Date.now()): void {
  if (failures.size > CROWDED) {
    forgetOldFailures(now);
  }
  const record = failures.get(email);
  if (record && isRecent(record, now)) {
    record.count += 1;
  } else {
    failures.set(email, { count: 1, since: now });
  }
}

export function forgiveFailures(email: string): void {
  failures.delete(email);
}

function isRecent({ since }: Failures, now: number): boolean {
  return now - since < WINDOW_MS;
}

function forgetOldFailures(now: number): void {
  for (const [email, record] of failures) {
    if (!isRecent(record, now)) {
      failures.delete(email);
    }
  }
}
