import { HttpError } from "../http-error.ts";
import type { HttpResponse } from "../http-types.ts";
import { RobotsError } from "../robots-error.ts";

const REFUSALS = new Set([401, 403, 407, 429]);
const MAX_REFUSALS_IN_A_ROW = 5;

export function isRefusal(status: number | undefined): boolean {
  return status !== undefined && REFUSALS.has(status);
}

export function isForbiddenByRobots(problem: unknown): boolean {
  return problem instanceof RobotsError && problem.forbidden;
}

export class Patience {
  private readonly maxFailures: number;
  private failures = 0;
  private refusals = 0;

  constructor(maxFailures: number) {
    this.maxFailures = maxFailures;
  }

  get refusalsInARow(): number {
    return this.refusals;
  }

  get isOver(): boolean {
    return this.failures >= this.maxFailures || this.refusals >= MAX_REFUSALS_IN_A_ROW;
  }

  noteFailure(problem: unknown): void {
    this.failures += 1;
    if (problem instanceof HttpError && isRefusal(problem.status)) {
      this.refusals += 1;
    }
  }

  noteAnswer({ status }: HttpResponse): void {
    this.failures = 0;
    this.refusals = isRefusal(status) ? this.refusals + 1 : 0;
  }
}
