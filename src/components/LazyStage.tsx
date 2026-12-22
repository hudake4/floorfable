"use client";

import dynamic from "next/dynamic";

export const LazyStage = dynamic(
  async () => {
    const { Stage } = await import("./stage/Stage.tsx");
    return Stage;
  },
  { ssr: false },
);
