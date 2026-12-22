import { invalidate, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { Plan, Wall } from "../lib/plan/build.ts";
import { drawnHeight, lowestRise, nextRise, placesInWave, riseAt, RISE_SECONDS } from "../lib/plan/rise.ts";
import { solidWalls } from "../lib/plan/wall-geometry.ts";
import { layFlat, risenShadow } from "../lib/rising-walls.ts";

/**
 * How long the walls of a plan have been rising. Kept outside React, as it changes every frame.
 * `lowestRise(rise.current.seconds)` goes from 0, flat, to 1 once every wall is up.
 */
export type Rise = { plan: Plan | null; seconds: number };

export const notRisen = (): Rise => ({ plan: null, seconds: 0 });

/** Moves the rise on before anything that draws it. */
const FIRST = -1;

/** Raises the walls whenever there's a new plan, and asks for frames until they're up. Must be drawn along with the home. */
export function RiseClock({ plan, rise, walking }: { plan: Plan; rise: RefObject<Rise>; walking: boolean }) {
  const still = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  useFrame((_, delta) => {
    const now = rise.current;
    // The clock starts with the first frame drawn, not when React sets up the view. That frame is always flat.
    const isNew = now.plan !== plan;
    if (!isNew && now.seconds === RISE_SECONDS) return;
    const seconds = walking || still.matches ? RISE_SECONDS : isNew ? 0 : nextRise(now.seconds, delta);
    rise.current = { plan, seconds };
    if (seconds < RISE_SECONDS) invalidate();
  }, FIRST);
  return null;
}

/** The solid walls and their shadow, drawn as far up as they are, along with the windows. The panes need one group per wall. */
export function useRisingWalls(walls: Wall[], rise: RefObject<Rise>) {
  // Made in one go: React may run this twice and keep either result, so a shape and what raises it must be a pair.
  const { solid, draw } = useMemo(() => {
    const solid = solidWalls(walls);
    return { solid, draw: layFlat(solid, walls) };
  }, [walls]);
  useEffect(() => () => solid.dispose(), [solid]);
  const places = useMemo(() => placesInWave(walls), [walls]);
  const panes = useRef<THREE.Group>(null);
  const shadow = useMemo(risenShadow, []);
  useEffect(() => () => shadow.dispose(), [shadow]);
  useFrame(() => {
    const { seconds } = rise.current;
    draw(seconds);
    panes.current!.children.forEach((wall, i) => wall.scale.setY(drawnHeight(riseAt(places[i]!, seconds))));
  });
  return { solid, shadow, panes };
}

/**
 * Keeps the sun's shadows in step with the walls. The unseen roof rests on the lowest wall: any higher
 * and the sun would get in under it, or it would shade the flat plan from the air.
 */
export function useRisingShadows(lamp: RefObject<THREE.DirectionalLight | null>, rise: RefObject<Rise>) {
  const roof = useRef<THREE.Group>(null);
  const drawn = useRef(-1);
  useFrame(() => {
    const { seconds } = rise.current;
    if (drawn.current === seconds) return;
    drawn.current = seconds;
    roof.current!.scale.setY(drawnHeight(lowestRise(seconds)));
    lamp.current!.shadow.needsUpdate = true;
  });
  return roof;
}
