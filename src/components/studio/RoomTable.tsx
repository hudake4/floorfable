import type { ReactNode } from "react";

import type { Plan } from "../../lib/plan/model.ts";
import { formatArea, formatLength } from "../../lib/plan/units.ts";
import type { Units } from "../../lib/plan/units.ts";
import { withKeys } from "../../lib/with-keys.ts";

export function RoomTable({ plan, units }: { plan: Plan; units: Units }): ReactNode {
  const hasGarage = plan.rooms.some(({ kind }) => kind === "garage");
  const indoorArea = plan.rooms
    .filter(({ kind }) => kind !== "outdoor" && kind !== "garage")
    .reduce((sum, { area }) => sum + area, 0);
  return (
    <section>
      <table>
        <caption>
          {formatLength(plan.width, units)} by {formatLength(plan.depth, units)}
          {plan.scale.source === "estimated" ? ", estimated" : ""}
        </caption>
        <tbody>
          {withKeys(plan.rooms, ({ name }) => name).map(({ key, item: { name, area } }) => (
            <tr key={key}>
              <th scope="row">{name}</th>
              <td>{formatArea(area, units)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{hasGarage ? "Indoor total without garage" : "Indoor total"}</th>
            <td>{formatArea(indoorArea, units)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
