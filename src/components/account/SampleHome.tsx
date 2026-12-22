"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { ReactNode } from "react";

import { buildPlan } from "../../lib/plan/build.ts";
import { samplePlan } from "../../lib/sample.ts";
import { HideIfBroken } from "../HideIfBroken.tsx";
import { LazyStage } from "../LazyStage.tsx";

const FROM_THE_FRONT_CORNER = [-0.4, 0.68, 0.62] as const;

export function SampleHome(): ReactNode {
  const plan = useMemo(() => buildPlan(samplePlan), []);
  return (
    <section className="sample-home" aria-label="The sample home">
      <div className="sample-model" aria-hidden="true" inert>
        <HideIfBroken>
          <LazyStage
            plan={plan}
            mode="model"
            units="ft"
            sun={null}
            furnished={false}
            seenFrom={FROM_THE_FRONT_CORNER}
          />
        </HideIfBroken>
      </div>
      <Link href="/sample">Look around the sample home</Link>
    </section>
  );
}
