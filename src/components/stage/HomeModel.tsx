import { memo } from "react";
import type { ReactNode } from "react";

import type { Plan } from "../../lib/plan/model.ts";
import { withKeys } from "../../lib/with-keys.ts";
import { Ceilings } from "./Ceilings.tsx";
import type { EntryRef } from "./entry.ts";
import { Floor } from "./Floor.tsx";
import type { MotionRef } from "./motion.ts";
import { FloorReflections } from "./reflections/FloorReflections.tsx";
import type { RiseRef } from "./rise.ts";
import { useSurfaces } from "./use-surfaces.ts";
import { Walls } from "./Walls.tsx";

type HomeModelProps = { plan: Plan; walking: boolean; entry: EntryRef; rise: RiseRef; motion: MotionRef };

export const HomeModel = memo<HomeModelProps>(HomeModelView);

function HomeModelView({ plan, walking, entry, rise, motion }: HomeModelProps): ReactNode {
  const surfaces = useSurfaces(plan.rooms);
  return (
    <>
      {withKeys(plan.rooms, ({ name }) => name).map(({ key, item: room }) => (
        <Floor key={key} room={room} material={surfaces.floor(room.kind)} />
      ))}
      {walking && <Ceilings rooms={plan.rooms} material={surfaces.ceiling} entry={entry} />}
      <Walls walls={plan.walls} material={surfaces.walls} rise={rise} />
      <FloorReflections surfaces={surfaces} walking={walking} entry={entry} motion={motion} />
    </>
  );
}
