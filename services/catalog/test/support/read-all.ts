import type { ScanReport } from "../../src/adapters/types.ts";
import type { RawProduct } from "../../src/types.ts";

export type AllRead = { found: RawProduct[]; report: ScanReport };

export async function readAll(
  products: AsyncGenerator<RawProduct, ScanReport>,
  found: RawProduct[] = [],
): Promise<AllRead> {
  const next = await products.next();
  if (next.done === true) {
    return { found, report: next.value };
  }
  found.push(next.value);
  return readAll(products, found);
}
