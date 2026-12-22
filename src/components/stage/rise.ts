import type { RefObject } from "react";

import type { Plan } from "../../lib/plan/model.ts";

export type Rise = { plan: Plan | null; seconds: number };
export type RiseRef = RefObject<Rise>;

export function notRisen(): Rise {
  return { plan: null, seconds: 0 };
}
