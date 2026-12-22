import type { ScanReport } from "../adapters/types.ts";
import type { RawProduct } from "../types.ts";

export class Scan {
  private ending: { report: ScanReport } | { problem: unknown } | null = null;

  get report(): ScanReport | null {
    return this.ending && "report" in this.ending ? this.ending.report : null;
  }

  get problem(): unknown {
    return this.ending && "problem" in this.ending ? this.ending.problem : null;
  }

  async *follow(products: AsyncGenerator<RawProduct, ScanReport>): AsyncGenerator<RawProduct> {
    try {
      this.ending = { report: yield* products };
    } catch (error) {
      this.ending = { problem: error };
    }
  }
}
