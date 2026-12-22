"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import { buildPlan } from "../../lib/plan/build.ts";
import { samplePlan } from "../../lib/sample.ts";
import { LazyStage } from "../LazyStage.tsx";
import type { ViewMode } from "../stage/view-mode.ts";

export function SampleHome(): ReactNode {
  const plan = useMemo(() => buildPlan(samplePlan), []);
  const [mode, setMode] = useState<ViewMode>("model");
  return (
    <aside className="auth-home">
      <div className="auth-model" aria-hidden="true">
        <LazyStage plan={plan} mode={mode} units="ft" sun={null} furnished onLeaveWalk={() => setMode("model")} />
      </div>
      <Link href="/">Look around the sample home</Link>
    </aside>
  );
}
