import { DoubleSide, FrontSide, MeshStandardMaterial, Vector2 } from "three";
import type { MeshStandardMaterialParameters, Texture } from "three";

import { floorFor, pictureUrl, SURFACES } from "../../lib/materials.ts";
import type { PicturePart, SurfaceName } from "../../lib/materials.ts";
import type { RoomKind } from "../../lib/plan/schema.ts";
import { createRoomInFloor, letReflect } from "./reflections/room-in-floor.ts";
import type { RoomInFloor } from "./reflections/room-in-floor.ts";
import { drawRisen } from "./rising-walls.ts";
import { hideRepeats } from "./surface-shader.ts";
import { createDot, createSurfaceTexture, tintFor } from "./surface-textures.ts";

export type LoadPicture = (url: string) => Promise<TexImageSource>;
export type SurfaceMaterials = {
  floor: (kind: RoomKind) => MeshStandardMaterial;
  walls: MeshStandardMaterial;
  ceiling: MeshStandardMaterial;
  load: (loadPicture: LoadPicture, onArrival: () => void) => () => void;
  room: RoomInFloor;
  canReflect: boolean;
  reflect: (isOn: boolean) => void;
  dispose: () => void;
};

type Covering = { name: SurfaceName; plain: string; material: MeshStandardMaterial };
type Disposable = { dispose: () => void };

const PARTS: PicturePart[] = ["color", "normal"];
const WHITE = "#ffffff";

export function makeSurfaceMaterials(kinds: RoomKind[]): SurfaceMaterials {
  const flat = createDot(128, 128, 255);
  const owned = new Set<Disposable>([flat]);

  function cover(name: SurfaceName, plain: string, extra: MeshStandardMaterialParameters): Covering {
    const { meters, roughness, bumps, variety } = SURFACES[name];
    const white = createDot(255, 255, 255);
    white.repeat.setScalar(1 / meters);
    const normalScale = new Vector2(bumps, bumps);
    const material = new MeshStandardMaterial({
      color: plain,
      roughness,
      map: white,
      normalMap: flat,
      normalScale,
      ...extra,
    });
    if (variety !== undefined) {
      hideRepeats(material, variety);
    }
    owned.add(white).add(material);
    return { name, plain, material };
  }

  const floorNames = [...new Set(kinds.map((kind) => floorFor(kind)))];
  const floors = floorNames.map((name) => cover(name, SURFACES[name].plain, { side: DoubleSide }));
  const ceiling = cover("plaster", SURFACES.plaster.plain, { side: FrontSide });
  const walls = cover("plaster", WHITE, { vertexColors: true, shadowSide: DoubleSide });
  drawRisen(walls.material);
  const coverings = [...floors, ceiling, walls];
  const room = createRoomInFloor();
  const switches = floors
    .filter(({ name }) => SURFACES[name].reflects > 0)
    .map(({ name, material }) => letReflect(material, SURFACES[name].reflects, room));

  return {
    floor: (kind) => findFloor(floors, kind),
    walls: walls.material,
    ceiling: ceiling.material,
    room,
    canReflect: switches.length > 0,
    reflect: (isOn) => {
      for (const switchReflection of switches) {
        switchReflection(isOn);
      }
    },
    load: (loadPicture, onArrival) =>
      loadTextures(new Set(coverings.map(({ name }) => name)), loadPicture, (name, part, texture) => {
        owned.add(texture);
        for (const covering of coverings.filter((candidate) => candidate.name === name)) {
          applyTexture(covering, part, texture);
        }
        onArrival();
      }),
    dispose: () => {
      for (const resource of owned) {
        resource.dispose();
      }
    },
  };
}

function findFloor(floors: Covering[], kind: RoomKind): MeshStandardMaterial {
  const floor = floors.find(({ name }) => name === floorFor(kind));
  if (!floor) {
    throw new Error(`These materials were made for a home with no ${kind}.`);
  }
  return floor.material;
}

function applyTexture({ name, plain, material }: Covering, part: PicturePart, texture: Texture): void {
  if (part === "normal") {
    material.normalMap = texture;
    return;
  }
  material.map = texture;
  material.color.copy(tintFor(SURFACES[name], plain));
}

function loadTextures(
  names: Set<SurfaceName>,
  loadPicture: LoadPicture,
  onTexture: (name: SurfaceName, part: PicturePart, texture: Texture) => void,
): () => void {
  let isStopped = false;

  async function loadPart(name: SurfaceName, part: PicturePart): Promise<void> {
    const picture = await loadOrGiveUp(loadPicture, pictureUrl(name, part));
    if (picture && !isStopped) {
      onTexture(name, part, createSurfaceTexture(picture, part, SURFACES[name].meters));
    }
  }

  for (const name of names) {
    for (const part of PARTS) {
      void loadPart(name, part);
    }
  }
  return () => {
    isStopped = true;
  };
}

async function loadOrGiveUp(loadPicture: LoadPicture, url: string): Promise<TexImageSource | null> {
  try {
    return await loadPicture(url);
  } catch {
    return null;
  }
}
