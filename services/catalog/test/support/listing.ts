import type { Adapter, ScanReport } from "../../src/adapters/types.ts";
import type { RawProduct } from "../../src/types.ts";

export type Ending = Partial<ScanReport> & { error?: Error };

export function listing(products: readonly RawProduct[], ending: Ending = {}): { shopify: Adapter } {
  const { error, ...report } = ending;
  return {
    shopify: async function* shopify() {
      yield* products;
      if (error) {
        throw error;
      }
      const complete = await Promise.resolve({ complete: true, stillListed: [], ...report });
      return complete;
    },
  };
}
