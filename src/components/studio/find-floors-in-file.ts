import type { Floor } from "../../lib/floors.ts";
import { itemAt } from "../../lib/item-at.ts";
import { requestFloors } from "./api.ts";
import { openDocument } from "./document.ts";
import type { OpenDocument } from "./document.ts";

export type CutFloor = { name: string; picture: Blob };
type FloorSearch = { isPdf: boolean; floors: CutFloor[]; note: string | null };

export async function findFloorsInFile(file: File, signal: AbortSignal): Promise<FloorSearch> {
  const opened = await openDocument(file);
  try {
    signal.throwIfAborted();
    const overviews = await Array.fromAsync(opened.pages, async (page) => page.overview());
    const found = await searchPages(opened, overviews, signal);
    const floors = await cutOut(opened, found);
    signal.throwIfAborted();
    return { isPdf: opened.isPdf, floors, note: describeSkippedPages(opened) };
  } finally {
    opened.close();
  }
}

async function searchPages({ isPdf }: OpenDocument, overviews: Blob[], signal: AbortSignal): Promise<Floor[]> {
  try {
    return await requestFloors(overviews, signal);
  } catch (error) {
    const canBeReadWhole = !isPdf && !signal.aborted;
    if (canBeReadWhole) {
      return [];
    }
    throw error;
  }
}

async function cutOut({ isPdf, pages }: OpenDocument, found: Floor[]): Promise<CutFloor[]> {
  if (!isPdf && found.length <= 1) {
    return [];
  }
  return Array.fromAsync(found, async ({ name, page, box }) => ({ name, picture: await itemAt(pages, page).cut(box) }));
}

function describeSkippedPages({ pages, pageCount }: OpenDocument): string | null {
  return pages.length < pageCount ? `Only the first ${pages.length} of ${pageCount} pages were searched.` : null;
}
