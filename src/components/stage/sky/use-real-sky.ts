import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";

import { useQuality } from "../../quality/use-quality.ts";
import { requestSky } from "./request-sky.ts";
import type { SkyLight } from "./sky-light.ts";
import type { Sky } from "./sky.ts";

const ARRIVAL_SECONDS = 0.8;
const LONGEST_FRAME = 1 / 30;

export type RealSkyState = { sky: Sky | null; light: SkyLight | null; arrival: () => number };

export function useRealSky(altitude: number): RealSkyState {
  const isWanted = useQuality() === "high";
  const loaded = useLoadedSky(isWanted);
  const sky = isWanted ? loaded : null;
  const light = useMemo(() => sky?.lightAt(altitude) ?? null, [sky, altitude]);
  const arrival = useArrival(sky);
  return { sky, light, arrival };
}

function useLoadedSky(isWanted: boolean): Sky | null {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const [sky, setSky] = useState<Sky | null>(null);

  useEffect(() => {
    if (!isWanted) {
      return;
    }
    const leaving = new AbortController();

    async function load(): Promise<void> {
      const loaded = await requestSky({ gl, camera, signal: leaving.signal });
      if (loaded) {
        setSky(loaded);
        invalidate();
      }
    }

    void load();
    return () => {
      leaving.abort();
      setSky(null);
    };
  }, [isWanted, gl, camera]);

  useEffect(() => () => sky?.dispose(), [sky]);

  return sky;
}

function useArrival(sky: Sky | null): () => number {
  const arrived = useRef<{ sky: Sky | null; share: number }>({ sky: null, share: 0 });
  const arrival = (): number => (sky && arrived.current.sky === sky ? arrived.current.share : 0);

  useFrame((_, delta) => {
    const share = arrival();
    if (!sky || share === 1) {
      return;
    }
    arrived.current = { sky, share: Math.min(1, share + Math.min(delta, LONGEST_FRAME) / ARRIVAL_SECONDS) };
    invalidate();
  });

  return arrival;
}
