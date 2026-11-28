import type { LookupAddress, LookupOptions } from 'node:dns';
import { lookup as lookupCallback } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent } from 'undici';
import type { FetchedPage } from './judge';

/** Thrown when the link may not be opened (not http/https, or it points inside our network). */
export class UnsafeUrlError extends Error {}

/** True for loopback, private, link-local and other addresses a public job ad never uses. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(ip) === 4) {
    const [a = 0, b = 0, c = 0] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      // Special-use and test ranges: 192.0.0/24, 192.0.2/24, 198.18/15, 198.51.100/24, 203.0.113/24.
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }
  if (isIP(ip) === 6) {
    // An IPv4 address inside IPv6 (::ffff:10.0.0.1, ::ffff:a00:1, or NAT64 64:ff9b::…) is
    // judged as that IPv4 address.
    const embedded = embeddedIpv4(ip);
    if (embedded) return isPrivateAddress(embedded);
    return (
      ip === '::' ||
      ip === '::1' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb') ||
      ip.startsWith('ff') ||
      ip.startsWith('2001:db8:')
    );
  }
  return false;
}

/** The IPv4 address in an IPv4-mapped or NAT64 IPv6 address, or null. */
function embeddedIpv4(ip: string): string | null {
  const match = /^(?:::ffff:|64:ff9b::)(.+)$/.exec(ip);
  const tail = match?.[1];
  if (!tail) return null;
  if (isIP(tail) === 4) return tail;
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
  if (!hex?.[1] || !hex[2]) return null;
  const high = parseInt(hex[1], 16);
  const low = parseInt(hex[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

/**
 * Looks a host name up when the connection is made and refuses private addresses there too.
 * Checking only before fetching is not enough: a name can answer "public" to the check and
 * "private" a moment later when fetch looks it up again (DNS rebinding).
 */
export function publicOnlyLookup(
  hostname: string,
  options: LookupOptions,
  callback: (error: Error | null, address: string | LookupAddress[], family?: number) => void,
): void {
  lookupCallback(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) {
      callback(error, []);
      return;
    }
    const [first] = addresses;
    if (!first || addresses.some((entry) => isPrivateAddress(entry.address))) {
      callback(new UnsafeUrlError('Local links are not checked'), []);
      return;
    }
    if (options.all) callback(null, addresses);
    else callback(null, first.address, first.family);
  });
}

/** The connection pool for job links: every connection goes through publicOnlyLookup. */
const publicOnly = new Agent({ connect: { lookup: publicOnlyLookup } });

/** Refuses links that aren't http(s), or whose host is (or resolves to) a private address. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError('Not a valid link');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeUrlError('Only http and https links are checked');
  }
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new UnsafeUrlError('Local links are not checked');
  }
  const addresses = isIP(host.replace(/^\[|\]$/g, ''))
    ? [host]
    : (await lookup(host, { all: true })).map((entry) => entry.address);
  if (addresses.some(isPrivateAddress)) throw new UnsafeUrlError('Local links are not checked');
  return url;
}

export interface FetchOptions {
  timeoutMs: number;
  /** Most bytes of the page to read. Job ads fit easily; this stops a huge download. */
  maxBytes?: number;
  maxRedirects?: number;
}

const HEADERS = {
  // A normal browser User-Agent: many job sites answer 403 to anything else.
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en,de;q=0.8',
};

async function readText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    chunks.push(chunk.value);
    size += chunk.value.byteLength;
    if (size >= maxBytes) {
      await reader.cancel();
      break;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Opens a job link like a browser would, following redirects by hand so every hop is checked
 * with assertPublicUrl (a public link can't redirect us into the server's own network).
 */
export async function fetchPage(
  link: string,
  { timeoutMs, maxBytes = 1_000_000, maxRedirects = 5 }: FetchOptions,
): Promise<FetchedPage> {
  const signal = AbortSignal.timeout(timeoutMs);
  let current = link;
  for (let hop = 0; ; hop += 1) {
    const url = await assertPublicUrl(current);
    const res = await fetch(url, {
      headers: HEADERS,
      redirect: 'manual',
      signal,
      // Node's fetch takes an undici connection pool; the DOM types don't know the option.
      ...({ dispatcher: publicOnly } as object),
    });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location && hop < maxRedirects) {
      await res.body?.cancel();
      current = new URL(location, url).href;
      continue;
    }
    return {
      status: res.status,
      url: link,
      finalUrl: url.href,
      body: await readText(res, maxBytes),
    };
  }
}
