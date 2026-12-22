import { buildPlan } from "../../lib/plan/build.ts";
import type { Plan } from "../../lib/plan/model.ts";
import type { RawPlan } from "../../lib/plan/schema.ts";
import { SAMPLE_IMAGE, samplePlan } from "../../lib/sample.ts";

export type Home = {
  title: string;
  src: string;
  width: number;
  height: number;
  raw: RawPlan;
  plan: Plan;
  uploadedPicture: Blob | null;
  saved: SavedFable | null;
};

export type SavedFable = { id: string; ownerId: string };

export type FloorChoice = { name: string; picture: Blob; src: string; home: Home | null };

export type Building = { title: string; note: string | null; floors: FloorChoice[] };

export function createSampleHome(): Home {
  return {
    title: "Sample apartment",
    ...SAMPLE_IMAGE,
    raw: samplePlan,
    plan: buildPlan(samplePlan),
    uploadedPicture: null,
    saved: null,
  };
}
