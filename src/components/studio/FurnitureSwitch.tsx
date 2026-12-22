import type { ReactNode } from "react";

type FurnitureSwitchProps = { on: boolean; onChange: (on: boolean) => void };

export function FurnitureSwitch({ on, onChange }: FurnitureSwitchProps): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={on} className="furniture-toggle" onClick={() => onChange(!on)}>
      Furniture
    </button>
  );
}
