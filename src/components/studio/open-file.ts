import { AppError } from "../app-error.ts";
import { findFloorsInFile } from "./find-floors-in-file.ts";
import type { CutFloor } from "./find-floors-in-file.ts";

type OpenedFile = { title: string; note: string | null; floors: CutFloor[] };

export async function openFile(file: File, signal: AbortSignal): Promise<OpenedFile> {
  const title = file.name.replace(/\.[^.]+$/u, "");
  const { isPdf, floors, note } = await findFloorsInFile(file, signal);
  if (floors.length > 1) {
    return { title, note, floors };
  }
  if (!isPdf) {
    return { title, note, floors: [{ name: title, picture: file }] };
  }
  if (floors.length === 0) {
    const advice = note ?? "Try a different file, or upload a picture of the plan.";
    throw new AppError(`No complete floor plan was found in ${file.name}. ${advice}`);
  }
  return { title, note, floors };
}
