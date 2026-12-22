import type { Piece } from "./furniture/catalog.ts";
import { furnitureBarriers, furnitureBlocks } from "./furniture/solid.ts";
import type { Plan } from "./model.ts";
import { findBarriers } from "./walk.ts";
import type { Barrier } from "./walk.ts";
import { wallBlocks } from "./wall-gaps.ts";
import type { Block } from "./wall-gaps.ts";

export type Surroundings = { plan: Plan; blocks: Block[]; barriers: Barrier[] };

export function surroundingsOf(plan: Plan, pieces: Piece[]): Surroundings {
  return {
    plan,
    blocks: [...wallBlocks(plan), ...furnitureBlocks(pieces)],
    barriers: [...findBarriers(plan), ...furnitureBarriers(pieces)],
  };
}
