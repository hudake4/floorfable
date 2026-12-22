import { Object3D } from "three";
import { describe, expect, it } from "vitest";

import { CameraPlace } from "./camera-place.ts";

const FRAMES_PER_SECOND = 60;

describe("following the camera", () => {
  it("notices the first look, steps and turns, but not standing still", () => {
    const camera = new Object3D();
    const place = new CameraPlace();

    expect(place.follow(camera)).toBe(true);
    expect(place.follow(camera)).toBe(false);

    camera.position.x += 0.01;

    expect(place.follow(camera)).toBe(true);

    camera.rotation.y += 0.002;

    expect(place.follow(camera)).toBe(true);
    expect(place.follow(camera)).toBe(false);
  });

  it("notices a very slow walk sooner or later", () => {
    const camera = new Object3D();
    const place = new CameraPlace();
    place.follow(camera);
    const moves = Array.from({ length: 10 }, () => {
      camera.position.x += 0.0003;
      return place.follow(camera);
    });

    expect(moves).toContain(true);
  });

  it("lets a fast turn that fades away come to an end within three seconds", () => {
    const camera = new Object3D();
    const place = new CameraPlace();
    let turn = 0.05;
    const moves = Array.from({ length: 10 * FRAMES_PER_SECOND }, () => {
      camera.rotation.y += turn;
      turn *= 0.95;
      return place.follow(camera);
    });

    expect(moves.lastIndexOf(true)).toBeLessThan(3 * FRAMES_PER_SECOND);
  });
});
