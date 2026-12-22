import type { Pool } from "../database.ts";
import type { Source } from "../sources.ts";
import type { ProductRecord } from "../types.ts";
import { productsNeedingDetail, saveDetail } from "./details.ts";
import { claim, finish, renew } from "./leases.ts";
import { archiveUnseen, markListed } from "./listed.ts";
import { saveProducts } from "./save-products.ts";
import { syncSources } from "./sync-sources.ts";
import type {
  ArchiveOutcome,
  ClaimFilter,
  Detail,
  Lease,
  ProductForSizing,
  RunOutcome,
  Suspicion,
  Timing,
} from "./types.ts";

export class IngestStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async syncSources(sources: readonly Source[], mirrorUnconfirmed: boolean): Promise<void> {
    await syncSources(this.pool, sources, mirrorUnconfirmed);
  }

  async claim(owner: string, leaseMs: number, only?: ClaimFilter): Promise<Lease | null> {
    return claim(this.pool, owner, leaseMs, only);
  }

  async renew(lease: Lease, leaseMs: number): Promise<boolean> {
    return renew(this.pool, lease, leaseMs);
  }

  async finish(lease: Lease, outcome: RunOutcome, timing: Timing): Promise<void> {
    await finish(this.pool, lease, outcome, timing);
  }

  async saveProducts(lease: Lease, products: readonly ProductRecord[]): Promise<void> {
    await saveProducts(this.pool, lease, products);
  }

  async markListed(lease: Lease, externalIds: readonly string[]): Promise<void> {
    await markListed(this.pool, lease, externalIds);
  }

  async archiveUnseen(lease: Lease, suspicion: Suspicion): Promise<ArchiveOutcome> {
    return archiveUnseen(this.pool, lease, suspicion);
  }

  async productsNeedingDetail(sourceId: string, retryDays: number, limit: number): Promise<ProductForSizing[]> {
    return productsNeedingDetail(this.pool, sourceId, { retryDays, limit });
  }

  async saveDetail(lease: Lease, productId: string, detail: Detail | null): Promise<void> {
    await saveDetail(this.pool, lease, productId, detail);
  }
}
