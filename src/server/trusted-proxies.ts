import { z } from "zod";

import { findList } from "./env.ts";

const addressSchema = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()]);

export function findTrustedProxies(): string[] {
  const entries = findList("TRUSTED_PROXIES");
  const damaged = entries.filter((entry) => !addressSchema.safeParse(entry).success);
  if (damaged.length > 0) {
    throw new Error(`TRUSTED_PROXIES takes IP addresses and ranges like 10.0.0.0/8, not ${damaged.join(", ")}.`);
  }
  return entries;
}
