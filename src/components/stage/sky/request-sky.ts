import type { Camera, WebGLRenderer } from "three";

import type { Sky } from "./sky.ts";

type SkyRequest = { gl: WebGLRenderer; camera: Camera; signal: AbortSignal };

export async function requestSky({ gl, camera, signal }: SkyRequest): Promise<Sky | null> {
  try {
    const { loadSky } = await import("./load-sky.ts");
    const sky = await loadSky(gl, camera, signal);
    if (signal.aborted) {
      sky.dispose();
      return null;
    }
    return sky;
  } catch {
    return null;
  }
}
