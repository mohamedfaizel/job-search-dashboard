import type { LookupAddress, LookupOptions } from 'node:dns';
import { lookup as lookupCallback } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent } from 'undici';
import { isBlockedAddress } from '../common/blocked-address';
import type { FetchedPage } from './judge';

/** Thrown when the link may not be opened (not http/https, or it points inside our network). */
export class UnsafeUrlError extends Error {}

/**
 * True for loopback, private, link-local and other addresses a public job ad never uses, in any
 * IPv4 or IPv6 spelling. The same check as job links and company websites use.
 */
export const isPrivateAddress = isBlockedAddress;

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
