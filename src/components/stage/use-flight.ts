import { invalidate, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { Euler } from "three";
import type { PerspectiveCamera } from "three";

import type { Arrival } from "../../lib/plan/entrance.ts";
import { FLIGHT_SECONDS, planFlight } from "../../lib/plan/flight.ts";
import type { Flight, FlightPose, Pose } from "../../lib/plan/flight.ts";
import type { Block } from "../../lib/plan/wall-gaps.ts";
import { onTheGround } from "./entry.ts";
import type { EntryRef } from "./entry.ts";
import { asPerspective } from "./perspective.ts";

const WALKING_FOV = 70;
const FIRST_FRAME = 1 / 60;
const LONGEST_FRAME = 0.1;

export function useFlight(blocks: Block[], arrival: Arrival, entry: EntryRef): (delta: number) => boolean {
  const camera = asPerspective(useThree((state) => state.camera));
  const flight = useRef<Flight | null>(null);
  const seconds = useRef(0);

  useLayoutEffect(() => {
    const overviewFov = camera.fov;
    const prefersStillness = globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
    entry.current = { progress: 0, climbing: false, skip: prefersStillness };
    flight.current = null;
    seconds.current = 0;
    invalidate();
    return () => {
      setFov(camera, overviewFov);
      entry.current = onTheGround();
    };
  }, [camera, entry]);

  return (delta) => {
    if (entry.current.progress === 1) {
      return false;
    }
    if (!entry.current.skip) {
      flight.current ??= planFlight(blocks, arrival, poseOf(camera), WALKING_FOV);
    }
    seconds.current += seconds.current === 0 ? FIRST_FRAME : Math.min(delta, LONGEST_FRAME);
    if (!flight.current || entry.current.skip || seconds.current >= FLIGHT_SECONDS) {
      entry.current = onTheGround();
      setFov(camera, WALKING_FOV);
      return false;
    }

    const pose = flight.current.poseAt(seconds.current);
    moveCamera(camera, pose);
    entry.current.progress = pose.progress;
    entry.current.climbing = pose.climbing;
    invalidate();
    return true;
  };
}

function poseOf({ quaternion, position, fov }: PerspectiveCamera): Pose {
  const { x: pitch, y: heading } = new Euler().setFromQuaternion(quaternion, "YXZ");
  return { x: position.x, y: position.y, z: position.z, heading, pitch, fov };
}

function moveCamera(camera: PerspectiveCamera, pose: FlightPose): void {
  camera.position.set(pose.x, pose.y, pose.z);
  camera.rotation.set(pose.pitch, pose.heading, 0, "YXZ");
  setFov(camera, pose.fov);
}

function setFov(camera: PerspectiveCamera, fov: number): void {
  camera.fov = fov;
  camera.updateProjectionMatrix();
}
