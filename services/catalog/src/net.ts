import { lookup as dnsLookup } from "node:dns";
import type { LookupAddress, LookupOptions } from "node:dns";
import { BlockList, isIP, isIPv6 } from "node:net";

import { Agent } from "undici";

/**
 * Keeps the service from being talked into calling machines it shouldn't. A store controls the addresses in its
 * pages, its redirects and its DNS, and any of them could point at our own network or a cloud's metadata service.
 */

const internal = new BlockList();
const v4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
for (const [net, prefix] of v4) {
  internal.addSubnet(net, prefix, "ipv4");
}

const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
/** Parts of the public range that are for documentation, or wrap an IPv4 address we couldn't see inside. */
const oddV6 = new BlockList();
for (const [net, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  oddV6.addSubnet(net, prefix, "ipv6");
}

/** Whether an IP address is on the open internet, as opposed to this computer, its network or a cloud's insides. */
export function isPublicAddress(address: string): boolean {
  if (isIPv6(address)) {
    return publicV6.check(address, "ipv6") && !oddV6.check(address, "ipv6");
  }
  return isIP(address) === 4 && !internal.check(address, "ipv4");
}

export class BlockedAddressError extends Error {
  constructor(host: string) {
    super(`${host} isn't on the public internet, so it wasn't contacted`);
    this.name = "BlockedAddressError";
  }
}

/** Refuses addresses that name a private IP outright. Names are checked when they are looked up. */
export function assertPublicUrl(url: URL) {
  const host = url.hostname.replaceAll(/^\[|\]$/g, "");
  if ((isIP(host) && !isPublicAddress(host)) || /(^|\.)(localhost|local|internal)\.?$/i.test(host)) {
    throw new BlockedAddressError(host);
  }
}

type Lookup = (
  host: string,
  options: LookupOptions & { all: true },
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

/**
 * A DNS lookup that only gives out public addresses. It runs as part of connecting, so the address that was checked
 * is the address that is used, and a name can't change its answer in between.
 */
export function publicLookup(resolve: Lookup = dnsLookup) {
  return (
    host: string,
    options: LookupOptions,
    callback: (error: Error | null, address: string | LookupAddress[], family?: number) => void,
  ) => {
    resolve(host, { ...options, all: true }, (error, addresses) => {
      if (error) {
        callback(error, []);
        return;
      }
      const [first] = addresses;
      if (!first || addresses.some((a) => !isPublicAddress(a.address))) {
        callback(new BlockedAddressError(host), []);
        return;
      }
      if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, first.address, first.family);
      }
    });
  };
}

export const publicOnlyAgent = () => new Agent({ connect: { lookup: publicLookup() } });

/** Whether an address belongs to the store being read. Product pages that point somewhere else are ignored. */
export function sameSite(url: string, baseUrl: string): boolean {
  if (!URL.canParse(url) || !URL.canParse(baseUrl)) {
    return false;
  }
  const bare = (address: string) => new URL(address).host.replace(/^www\./, "");
  return bare(url) === bare(baseUrl);
}
