import type { ReactNode, Ref } from "react";

import type { Room } from "../../lib/plan/model.ts";
import { formatArea } from "../../lib/plan/units.ts";
import type { Units } from "../../lib/plan/units.ts";
import { withKeys } from "../../lib/with-keys.ts";

type RoomLabelsProps = { ref: Ref<HTMLDivElement>; rooms: Room[]; units: Units };

export function RoomLabels({ ref, rooms, units }: RoomLabelsProps): ReactNode {
  return (
    <div ref={ref} className="room-labels">
      {withKeys(rooms, ({ name }) => name).map(({ key, item: room }) => (
        <div key={key}>
          <strong>{room.name}</strong>
          <span>{formatArea(room.area, units)}</span>
        </div>
      ))}
    </div>
  );
}
