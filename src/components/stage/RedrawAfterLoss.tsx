import { invalidate } from "@react-three/fiber";
import type { ReactNode } from "react";

import { useContextRestored } from "./use-context-restored.ts";

export function RedrawAfterLoss(): ReactNode {
  useContextRestored(() => invalidate());
  return null;
}
