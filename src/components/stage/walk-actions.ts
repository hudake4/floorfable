import type { RefObject } from "react";

export type WalkAction = "forward" | "back" | "left" | "right" | "turn-left" | "turn-right" | "run";
export type HeldActions = RefObject<Set<WalkAction>>;
