import { lookup as dnsLookup } from 'node:dns';
import type { LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import type { Dispatcher } from 'undici';
import { Agent, request } from 'undici';
import { isBlockedAddress } from '../common/blocked-address';
import { isBlockedHost } from './job-posting';

/** Why a page could not be read; the web shows a line for each. */
export type PageProblem = 'BAD_LINK' | 'BLOCKED_SITE' | 'PAGE_UNREACHABLE' | 'NOT_A_PAGE';

export class PageError extends Error {
  /** `status` is the HTTP status when the site answered with an error (404, 500 ...). */
  constructor(
    readonly problem: PageProblem,
    readonly status?: number,
  ) {
    super(problem);
  }
}

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;

/**
 * True for addresses inside a private network, the machine itself, or other special ranges, in
 * any IPv4 or IPv6 spelling (see common/blocked-address.ts).
 */
export const isPrivateAddress = isBlockedAddress;

/**
 * DNS lookup that refuses private addresses. It runs when the socket connects, so a name that
 * points somewhere else on the second lookup can't sneak past a check made before.
 */
function publicLookup(
  hostname: string,
  options: object,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | LookupAddress[],
    family?: number,
  ) => void,
): void {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) {
      callback(err, '');
      return;
    }
    const list = addresses;
    if (list.length === 0 || list.some((a) => isPrivateAddress(a.address))) {
      callback(Object.assign(new Error('Private address'), { code: 'EPRIVATE' }), '');
      return;
    }
    const all = (options as { all?: boolean }).all;
    if (all) {
      callback(null, list);
      return;
    }
    const [one] = list;
    callback(null, one?.address ?? '', one?.family);
  });
}

const agent = new Agent({ connect: { lookup: publicLookup }, headersTimeout: TIMEOUT_MS });

/** Checks a link before it is fetched: http(s) on the normal ports, no blocked job board. */
export function checkLink(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new PageError('BAD_LINK');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new PageError('BAD_LINK');
  if (url.username || url.password || (url.port && url.port !== '80' && url.port !== '443')) {
    throw new PageError('BAD_LINK');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isPrivateAddress(host)) throw new PageError('BAD_LINK');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new PageError('BAD_LINK');
  }
  if (isBlockedHost(host)) throw new PageError('BLOCKED_SITE');
  return url;
}

export interface FetchOptions {
  /**
   * Read a plain-text file (robots.txt) instead of an HTML page. The body is read whatever
   * content type the server says, because many servers send robots.txt with a wrong one.
   */
  text?: boolean;
  /**
   * Called before each redirect is followed, after the address check. It may throw to stop
   * there, before anything is read from the new address (People checks robots.txt here).
   */
  beforeRedirect?: (next: URL) => Promise<void>;
  /** Who is asking, so a site's robots.txt rules for us can apply. */
  userAgent?: string;
}

/**
 * Reads one public web page the user asked for, like a browser would, and returns its HTML and
 * final link. It follows up to five redirects (each checked again), stops at 3 MB and 10
 * seconds, and never reaches private addresses or job boards that forbid apps.
 */
export async function fetchPage(
  raw: string,
  dispatcher: Dispatcher = agent,
  options: FetchOptions = {},
): Promise<{ html: string; url: string }> {
  let url = checkLink(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await request(url, {
        method: 'GET',
        dispatcher,
        headers: {
          'user-agent':
            options.userAgent ??
            'Mozilla/5.0 (compatible; JobSearchHunter/1.0; one page on request)',
          accept: options.text ? 'text/plain,*/*;q=0.5' : 'text/html,application/xhtml+xml',
          'accept-language': 'de,en;q=0.8',
        },
        bodyTimeout: TIMEOUT_MS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new PageError('PAGE_UNREACHABLE');
    }
    if (res.statusCode >= 300 && res.statusCode < 400) {
      const location = res.headers['location'];
      await res.body.dump();
      if (typeof location !== 'string') throw new PageError('PAGE_UNREACHABLE');
      const next = checkLink(new URL(location, url).toString());
      await options.beforeRedirect?.(next);
      url = next;
      continue;
    }
    if (res.statusCode !== 200) {
      await res.body.dump();
      throw new PageError('PAGE_UNREACHABLE', res.statusCode);
    }
    const type = String(res.headers['content-type'] ?? '');
    if (!options.text && !type.includes('html')) {
      await res.body.dump();
      throw new PageError('NOT_A_PAGE');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      size += buf.length;
      if (size > MAX_BYTES) break;
      chunks.push(buf);
    }
    return { html: Buffer.concat(chunks).toString('utf8'), url: url.toString() };
  }
  throw new PageError('PAGE_UNREACHABLE');
}
