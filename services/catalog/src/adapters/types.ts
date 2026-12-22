import type { HttpClient } from "../http-types.ts";
import type { Logger } from "../log.ts";
import type { Source } from "../sources.ts";
import type { RawProduct } from "../types.ts";

export type AdapterContext = { source: Source; http: HttpClient; log: Logger };

export type ScanReport = { complete: boolean; reason?: string; stillListed: string[] };

export type Adapter = (context: AdapterContext) => AsyncGenerator<RawProduct, ScanReport>;

export type Adapters = Readonly<Record<Source["type"], Adapter>>;
