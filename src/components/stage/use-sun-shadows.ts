import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import type { DirectionalLight, Group } from "three";

import { drawnHeight, lowestRise } from "../../lib/plan/rise.ts";
import type { RiseRef } from "./rise.ts";
import { useContextRestored } from "./use-context-restored.ts";

type SunShadows = { lamp: RefObject<DirectionalLight | null>; roof: RefObject<Group | null> };

export function useSunShadows(rise: RiseRef): SunShadows {
  const lamp = useRef<DirectionalLight>(null);
  const roof = useRef<Group>(null);
  const drawnSeconds = useRef<number>(null);

  useLayoutEffect(() => redrawShadows(lamp.current));
  useContextRestored(() => redrawShadows(lamp.current));

  useFrame(() => {
    const { seconds } = rise.current;
    if (drawnSeconds.current === seconds) {
      return;
    }
    drawnSeconds.current = seconds;
    roof.current?.scale.setY(drawnHeight(lowestRise(seconds)));
    redrawShadows(lamp.current);
  });

  return { lamp, roof };
}

function redrawShadows(lamp: DirectionalLight | null): void {
  if (lamp) {
    lamp.shadow.needsUpdate = true;
  }
}
