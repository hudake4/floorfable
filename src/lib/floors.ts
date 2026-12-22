/** Where one floor sits on a page, as fractions of the page's width and height. */
export type Box = { left: number; top: number; right: number; bottom: number };
/** Pages count from 0. */
export type Floor = { name: string; page: number; box: Box };

/** Only this many pages of a document are searched, which keeps the price of a long one small. */
export const MAX_PAGES = 12;

const MARGIN = 0.015;

/** Adds a little room around each floor, but never lets it run into a floor next to it. */
export function addMargins(floors: Floor[]): Floor[] {
  return floors.map((floor) => {
    const { left, top, right, bottom } = floor.box;
    const wide = { left: left - MARGIN, top: top - MARGIN, right: right + MARGIN, bottom: bottom + MARGIN };
    for (const { page, box } of floors) {
      if (page !== floor.page || box === floor.box) continue;
      if (box.top < bottom && box.bottom > top) {
        if (box.left >= right) wide.right = Math.min(wide.right, (right + box.left) / 2);
        if (box.right <= left) wide.left = Math.max(wide.left, (left + box.right) / 2);
      }
      if (box.left < right && box.right > left) {
        if (box.top >= bottom) wide.bottom = Math.min(wide.bottom, (bottom + box.top) / 2);
        if (box.bottom <= top) wide.top = Math.max(wide.top, (top + box.bottom) / 2);
      }
    }
    return {
      ...floor,
      box: { left: Math.max(0, wide.left), top: Math.max(0, wide.top), right: Math.min(1, wide.right), bottom: Math.min(1, wide.bottom) },
    };
  });
}
