import { existsSync, promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import { PageError } from '../job-page/safe-fetch';
import type { RobotsRules } from './robots';
import { ALLOW_ALL, parseRobots } from './robots';
import { SiteReader } from './site-reader.service';

/**
 * The folder of fake company websites for the browser tests (M7), or null. Only when the API
 * runs with NODE_ENV=test AND PEOPLE_TEST_SITES_DIR is set; a normal server never uses it.
 */
export function testSitesDir(env: NodeJS.ProcessEnv = process.env): string | null {
  const dir = env['PEOPLE_TEST_SITES_DIR'];
  return env['NODE_ENV'] === 'test' && dir ? resolve(dir) : null;
}

/** A host name of letters, digits, dots and dashes only, so it can be a folder name. */
function safeHost(host: string): boolean {
  if (host.length === 0 || host.length > 253 || host.startsWith('.')) return false;
  for (const char of host) {
    const ok =
      (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') || char === '.' || char === '-';
    if (!ok) return false;
  }
  return !host.includes('..');
}

/**
 * Test only: reads company "websites" from local files instead of the internet, so the browser
 * tests never open a real site. `https://acme.test/team` is the file `<dir>/acme.test/team.html`,
 * the home page is `index.html`, and `robots.txt` is read as it is. It opens no network
 * connection at all, so the real reader's private-network rules are not changed or bypassed.
 */
export class FixtureSiteReader extends SiteReader {
  private readonly logger = new Logger(FixtureSiteReader.name);

  constructor(private readonly dir: string) {
    super();
    this.logger.warn('People reads fake company websites from a local folder (tests only)');
  }

  /** The file for a URL, or null when it would be outside the folder. */
  private file(address: string, name?: string): string | null {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return null;
    }
    if (!safeHost(url.hostname)) return null;
    const page = name ?? (url.pathname === '/' ? 'index.html' : `${url.pathname.slice(1)}.html`);
    const path = resolve(join(this.dir, url.hostname, page));
    return path.startsWith(`${this.dir}${sep}`) ? path : null;
  }

  override async page(url: string): Promise<{ html: string; url: string }> {
    const path = this.file(url);
    if (!path || !existsSync(path)) throw new PageError('PAGE_UNREACHABLE', 404);
    return { html: await fs.readFile(path, 'utf8'), url };
  }

  override async robots(origin: string): Promise<RobotsRules | null> {
    const path = this.file(origin, 'robots.txt');
    if (!path || !existsSync(path)) return ALLOW_ALL;
    return parseRobots(await fs.readFile(path, 'utf8'));
  }

  override mx(domain: string): Promise<boolean | null> {
    return Promise.resolve(safeHost(domain) && existsSync(join(this.dir, domain)));
  }

  /** No real site to be polite to: no waiting. */
  override pause(): Promise<void> {
    return Promise.resolve();
  }
}
