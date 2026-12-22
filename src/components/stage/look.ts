import type { RefObject } from "react";

import { clamp } from "../../lib/plan/geometry.ts";

export type Look = { heading: number; pitch: number };

const STEEPEST_PITCH = 1.2;

export function turnLook(look: RefObject<Look>, left: number, up: number): void {
  look.current.heading += left;
  look.current.pitch = clamp(look.current.pitch + up, -STEEPEST_PITCH, STEEPEST_PITCH);
}
