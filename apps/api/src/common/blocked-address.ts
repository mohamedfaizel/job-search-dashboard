import { BlockList, isIP } from 'node:net';

/**
 * The one address check every fetch of a user-given or third-party link uses (job links, company
 * websites, the "still open" check). It answers: may the server connect to this IP address?
 *
 * The rules live in Node's own `net.BlockList`, not in string tests, because IPv6 has many
 * spellings of the same address. `[::ffff:127.0.0.1]` reaches us as `::ffff:7f00:1`, and a
 * prefix test on text misses that. Here every IPv6 address is first turned into its 8 numbers,
 * and any IPv4 address hidden inside it (mapped, compatible, NAT64, 6to4, Teredo) is checked too.
 */

/** IPv4 ranges a public website never uses (RFC 6890 special-purpose list and multicast). */
const IPV4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback (the machine itself)
  ['169.254.0.0', 16], // link-local, cloud metadata (169.254.169.254)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // old 6to4 relays
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, and 255.255.255.255 broadcast
];

/** IPv6 ranges a public website never uses. Ranges that carry an IPv4 address come later. */
const IPV6_BLOCKED: [string, number][] = [
  ['::', 96], // unspecified (::), loopback (::1) and the old IPv4-compatible form (::a.b.c.d)
  ['64:ff9b:1::', 48], // local-use NAT64
  ['100::', 64], // discard
  ['2001::', 23], // IETF protocol assignments, Teredo (2001::/32) included
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 tunnels: never a company website, and they hide an IPv4 address
  ['3fff::', 20], // documentation
  ['5f00::', 16], // segment routing
  ['fc00::', 7], // unique local (private)
  ['fe80::', 10], // link-local
  ['fec0::', 10], // old site-local
  ['ff00::', 8], // multicast
];

const blocked = new BlockList();
for (const [net, prefix] of IPV4_BLOCKED) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of IPV6_BLOCKED) blocked.addSubnet(net, prefix, 'ipv6');

/** "fe80::1%eth0" → "fe80::1", "[::1]" → "::1". */
function bare(address: string): string {
  return address
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/%.*$/, '');
}

/** The 8 groups of an IPv6 address as numbers, or null when it is not valid IPv6. */
export function ipv6Groups(address: string): number[] | null {
  const ip = bare(address);
  if (isIP(ip) !== 6) return null;
  let text = ip;
  // A dotted IPv4 tail ("::ffff:127.0.0.1") counts as two groups.
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted?.[1]) {
    const [a = 0, b = 0, c = 0, d = 0] = dotted[1].split('.').map(Number);
    const tail = `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
    text = text.slice(0, -dotted[1].length) + tail;
  }
  const [head = '', rest] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = rest ? rest.split(':') : [];
  const missing = 8 - left.length - right.length;
  const parts =
    rest === undefined ? left : [...left, ...Array<string>(missing).fill('0'), ...right];
  if (parts.length !== 8) return null;
  return parts.map((part) => parseInt(part, 16));
}

function ipv4From(high: number, low: number): string {
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

/**
 * The IPv4 address an IPv6 address carries, or null. Covers IPv4-mapped (::ffff:a.b.c.d),
 * IPv4-translated (::ffff:0:a.b.c.d), IPv4-compatible (::a.b.c.d), NAT64 (64:ff9b::a.b.c.d),
 * 6to4 (2002:AABB:CCDD::) and Teredo (2001:0:…, client address stored inverted).
 */
export function embeddedIpv4(address: string): string | null {
  const g = ipv6Groups(address);
  if (!g) return null;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;
  const zeros = (...xs: number[]) => xs.every((x) => x === 0);
  if (zeros(g0, g1, g2, g3, g4) && g5 === 0xffff) return ipv4From(g6, g7); // mapped
  if (zeros(g0, g1, g2, g3) && g4 === 0xffff && g5 === 0) return ipv4From(g6, g7); // translated
  if (zeros(g0, g1, g2, g3, g4, g5) && !zeros(g6)) return ipv4From(g6, g7); // compatible
  if (g0 === 0x64 && g1 === 0xff9b && zeros(g2, g3, g4, g5)) return ipv4From(g6, g7); // NAT64
  if (g0 === 0x2002) return ipv4From(g1, g2); // 6to4
  if (g0 === 0x2001 && g1 === 0) return ipv4From(g6 ^ 0xffff, g7 ^ 0xffff); // Teredo client
  return null;
}

/**
 * True when the server must not connect to this address: the machine itself, private networks,
 * link-local, cloud metadata, documentation, multicast and other special ranges, in any IPv4 or
 * IPv6 spelling. Anything that is not an IP address at all is refused too.
 */
export function isBlockedAddress(address: string): boolean {
  const ip = bare(address);
  const family = isIP(ip);
  if (family === 4) return blocked.check(ip, 'ipv4');
  if (family !== 6) return true;
  const inner = embeddedIpv4(ip);
  if (inner !== null && blocked.check(inner, 'ipv4')) return true;
  const groups = ipv6Groups(ip);
  if (!groups) return true;
  // BlockList is given the normalised form, so every spelling of one address matches alike.
  const normal = groups.map((x) => x.toString(16)).join(':');
  return blocked.check(normal, 'ipv6');
}
