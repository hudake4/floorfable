import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import type { Plan } from "../../lib/plan/model.ts";
import { createCanvasTexture } from "./canvas-texture.ts";

export function NorthArrow({ plan, facing }: { plan: Plan; facing: number }): ReactNode {
  const texture = useMemo(() => createCanvasTexture(drawArrow), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const size = Math.max(plan.width, plan.depth) * 0.13;
  return (
    <group position={[plan.width / 2 + size, -0.01, -plan.depth / 2 + size / 2]} rotation-y={(facing * Math.PI) / 180}>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

function drawArrow(context: CanvasRenderingContext2D): void {
  context.fillStyle = "#f2b632";
  context.beginPath();
  context.moveTo(128, 8);
  context.lineTo(176, 112);
  context.lineTo(128, 88);
  context.lineTo(80, 112);
  context.fill();
  context.font = "700 120px 'Bricolage Grotesque Variable', sans-serif";
  context.textAlign = "center";
  context.fillText("N", 128, 236);
}
