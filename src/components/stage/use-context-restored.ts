import { useThree } from "@react-three/fiber";
import { useEffect, useEffectEvent } from "react";

export function useContextRestored(onRestore: () => void): void {
  const canvas = useThree(({ gl }) => gl.domElement);
  const restore = useEffectEvent(onRestore);

  useEffect(() => {
    const listeners = new AbortController();
    canvas.addEventListener("webglcontextrestored", () => restore(), { signal: listeners.signal });
    return () => listeners.abort();
  }, [canvas]);
}
