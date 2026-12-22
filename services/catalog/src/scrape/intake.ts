import type { IngestStore } from "../ingest/ingest-store.ts";
import type { Lease } from "../ingest/types.ts";
import type { Logger } from "../log.ts";
import { message } from "../message.ts";
import { normalizeProduct } from "../products/normalize.ts";
import type { Source } from "../sources.ts";
import type { ProductRecord, RawProduct } from "../types.ts";

export type IntakeOptions = {
  store: IngestStore;
  lease: Lease;
  source: Source;
  rugHeightCm: number | null;
  log: Logger;
};

const BATCH = 100;

export class Intake {
  readonly unclear: string[] = [];
  private readonly options: IntakeOptions;
  private batch: ProductRecord[] = [];
  private seen = 0;
  private saved = 0;

  constructor(options: IntakeOptions) {
    this.options = options;
  }

  get counts(): { seen: number; saved: number; skipped: number } {
    const kept = this.saved + this.batch.length;
    return { seen: this.seen, saved: this.saved, skipped: this.seen - kept };
  }

  async take(raw: RawProduct): Promise<void> {
    this.seen += 1;
    const product = this.normalize(raw);
    if (product) {
      this.batch.push(product);
    }
    if (this.batch.length >= BATCH) {
      await this.flush();
    }
  }

  async flush(): Promise<void> {
    const products = this.batch;
    this.batch = [];
    this.saved += products.length;
    await this.options.store.saveProducts(this.options.lease, products);
  }

  private normalize(raw: RawProduct): ProductRecord | null {
    const { source, rugHeightCm, log } = this.options;
    try {
      const result = normalizeProduct(raw, source, rugHeightCm);
      return "product" in result ? result.product : null;
    } catch (error) {
      this.unclear.push(raw.externalId);
      log.warn(`${source.id}: couldn't make sense of ${raw.url}: ${message(error)}`);
      return null;
    }
  }
}
