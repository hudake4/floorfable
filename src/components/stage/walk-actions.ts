import type { RefObject } from "react";

export type WalkAction = "forward" | "back" | "left" | "right" | "turn-left" | "turn-right";
export type HeldActions = RefObject<Set<WalkAction>>;
