import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import type { BufferGeometry, Group, Material } from "three";

import { itemAt } from "../../lib/item-at.ts";
import type { Wall } from "../../lib/plan/model.ts";
import { drawnHeight, placesInWave, riseAt } from "../../lib/plan/rise.ts";
import type { RiseRef } from "./rise.ts";
import { createRisenShadow, layFlat } from "./rising-walls.ts";
import type { DrawRise } from "./rising-walls.ts";
import { solidWalls } from "./wall-geometry.ts";

type RisingWalls = { solid: BufferGeometry; shadow: Material; panesByWall: RefObject<Group | null> };

export function useRisingWalls(walls: Wall[], rise: RiseRef): RisingWalls {
  const { solid, draw } = useMemo(() => createFlatWalls(walls), [walls]);
  const places = useMemo(() => placesInWave(walls), [walls]);
  const shadow = useMemo(() => createRisenShadow(), []);
  const panesByWall = useRef<Group>(null);

  useEffect(() => () => solid.dispose(), [solid]);
  useEffect(() => () => shadow.dispose(), [shadow]);

  useFrame(() => {
    const { seconds } = rise.current;
    draw(seconds);
    for (const [index, panes] of panesByWall.current?.children.entries() ?? []) {
      panes.scale.setY(drawnHeight(riseAt(itemAt(places, index), seconds)));
    }
  });

  return { solid, shadow, panesByWall };
}

function createFlatWalls(walls: Wall[]): { solid: BufferGeometry; draw: DrawRise } {
  const solid = solidWalls(walls);
  return { solid, draw: layFlat(solid, walls) };
}
