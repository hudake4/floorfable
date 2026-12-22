import { invalidate, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { Plan } from "../lib/plan/build.ts";
import type { Arrival } from "../lib/plan/entrance.ts";
import { FLIGHT_SECONDS, planFlight, type Flight } from "../lib/plan/flight.ts";

const WALKING_FOV = 70;

/** How far into the home you are. Kept outside React, as it changes every frame. */
export type Entry = {
  /** 0 when you set off, 1 once you're on your feet. */
  progress: number;
  /** Still getting up over the walls from inside a room, where a ceiling would be in the way. */
  climbing: boolean;
  /** Set this to land at once. */
  skip: boolean;
};

export const onTheGround = (): Entry => ({ progress: 1, climbing: false, skip: true });

/** Flies the camera in when walk mode starts. Call what it returns on every frame; it's true for as long as you're in the air. */
export function useFlight(plan: Plan, arrival: Arrival, entry: RefObject<Entry>): (delta: number) => boolean {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const flight = useRef<Flight | null>(null);
  const seconds = useRef(0);

  useLayoutEffect(() => {
    const overviewFov = camera.fov;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    entry.current = { progress: 0, climbing: false, skip: still };
    flight.current = null;
    seconds.current = 0;
    invalidate();
    return () => {
      setFov(camera, overviewFov);
      entry.current = onTheGround();
    };
  }, [camera, entry]);

  return (delta) => {
    if (entry.current.progress === 1) return false;
    if (!flight.current && !entry.current.skip) {
      const { x: pitch, y: heading } = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
      const { x, y, z } = camera.position;
      flight.current = planFlight(plan, arrival, { x, y, z, heading, pitch, fov: camera.fov }, WALKING_FOV);
    }
    // The first delta covers the whole time nothing was drawn, and a later one may cover a stall.
    seconds.current += seconds.current === 0 ? 1 / 60 : Math.min(delta, 0.1);
    if (!flight.current || entry.current.skip || seconds.current >= FLIGHT_SECONDS) {
      entry.current = onTheGround();
      setFov(camera, WALKING_FOV);
      return false;
    }

    const pose = flight.current.poseAt(seconds.current);
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.set(pose.pitch, pose.heading, 0, "YXZ");
    setFov(camera, pose.fov);
    entry.current.progress = pose.progress;
    entry.current.climbing = pose.climbing;
    invalidate();
    return true;
  };
}

function setFov(camera: THREE.PerspectiveCamera, fov: number) {
  camera.fov = fov;
  camera.updateProjectionMatrix();
}
