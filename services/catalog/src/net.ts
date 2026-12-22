import { lookup as dnsLookup } from "node:dns";
import type { LookupAddress, LookupOptions } from "node:dns";
import { BlockList, isIP, isIPv6 } from "node:net";

import { Agent } from "undici";

import { BlockedAddressError } from "./blocked-address-error.ts";

type Lookup = (
  host: string,
  options: LookupOptions & { all: true },
  reply: (problem: Error | null, addresses: LookupAddress[]) => void,
) => void;

type LookupReply = (problem: Error | null, address: string | LookupAddress[], family?: number) => void;

const internalV4 = blockList("ipv4", [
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
]);
const publicV6 = blockList("ipv6", [["2000::", 3]]);
const documentationOrWrappedV6 = blockList("ipv6", [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
]);

export function isPublicAddress(address: string): boolean {
  if (isIPv6(address)) {
    return publicV6.check(address, "ipv6") && !documentationOrWrappedV6.check(address, "ipv6");
  }
  return isIP(address) === 4 && !internalV4.check(address, "ipv4");
}

export function assertPublicUrl(url: URL): void {
  const host = url.hostname.replaceAll(/^\[|\]$/gu, "");
  const isPrivateIp = isIP(host) !== 0 && !isPublicAddress(host);
  if (isPrivateIp || /(?:^|\.)(?:localhost|local|internal)\.?$/iu.test(host)) {
    throw new BlockedAddressError(host);
  }
}

export function publicLookup(
  resolve: Lookup = dnsLookup,
): (host: string, options: LookupOptions, reply: LookupReply) => void {
  return (host, options, reply) => {
    resolve(host, { ...options, all: true }, (problem, addresses) => {
      answerWithPublic({ host, all: options.all === true, reply }, problem, addresses);
    });
  };
}

function answerWithPublic(
  { host, all, reply }: { host: string; all: boolean; reply: LookupReply },
  problem: Error | null,
  addresses: LookupAddress[] = [],
): void {
  const [first] = addresses;
  if (problem) {
    reply(problem, []);
  } else if (!first || addresses.some(({ address }) => !isPublicAddress(address))) {
    reply(new BlockedAddressError(host), []);
  } else if (all) {
    reply(null, addresses);
  } else {
    reply(null, first.address, first.family);
  }
}

export function publicOnlyAgent(): Agent {
  return new Agent({ connect: { lookup: publicLookup() } });
}

export function sameSite(url: string, baseUrl: string): boolean {
  return URL.canParse(url) && URL.canParse(baseUrl) && bareHost(url) === bareHost(baseUrl);
}

function bareHost(address: string): string {
  return new URL(address).host.replace(/^www\./u, "");
}

function blockList(family: "ipv4" | "ipv6", subnets: readonly (readonly [string, number])[]): BlockList {
  const list = new BlockList();
  for (const [network, prefix] of subnets) {
    list.addSubnet(network, prefix, family);
  }
  return list;
}
