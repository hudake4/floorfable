import { SURFACE_NAMES } from "../src/lib/materials.ts";
import { createMaterialsFolder } from "./materials/files.ts";
import { makeRoom } from "./materials/room.ts";
import { makeSurface } from "./materials/surface.ts";

await createMaterialsFolder();
await Promise.all([...SURFACE_NAMES.map(async (name) => makeSurface(name)), makeRoom()]);
