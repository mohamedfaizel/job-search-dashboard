import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PageError } from '../job-page/safe-fetch';
import { FixtureSiteReader, testSitesDir } from './fixture-site-reader';
import { ALLOW_ALL } from './robots';

describe('testSitesDir', () => {
  it('is only on with NODE_ENV=test and the folder set', () => {
    expect(testSitesDir({ NODE_ENV: 'test', PEOPLE_TEST_SITES_DIR: '/x' })).toBe('/x');
    expect(testSitesDir({ NODE_ENV: 'production', PEOPLE_TEST_SITES_DIR: '/x' })).toBeNull();
    expect(testSitesDir({ PEOPLE_TEST_SITES_DIR: '/x' })).toBeNull();
    expect(testSitesDir({ NODE_ENV: 'test' })).toBeNull();
  });
});

describe('FixtureSiteReader', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sites-'));
  mkdirSync(join(dir, 'acme.test'));
  writeFileSync(join(dir, 'acme.test', 'index.html'), '<a href="/team">Team</a>');
  writeFileSync(join(dir, 'acme.test', 'team.html'), '<h3>Anna</h3>');
  writeFileSync(join(dir, 'acme.test', 'robots.txt'), 'User-agent: *\nDisallow: /intern');
  writeFileSync(join(dir, 'secret.html'), 'outside');
  const reader = new FixtureSiteReader(dir);

  it('reads pages and robots.txt from the folder', async () => {
    expect((await reader.page('https://acme.test/')).html).toContain('Team');
    expect(await reader.page('https://acme.test/team')).toEqual({
      html: '<h3>Anna</h3>',
      url: 'https://acme.test/team',
    });
    expect((await reader.robots('https://acme.test'))?.disallow).toEqual(['/intern']);
    expect(await reader.robots('https://other.test')).toEqual(ALLOW_ALL);
    expect(await reader.mx('acme.test')).toBe(true);
    expect(await reader.mx('other.test')).toBe(false);
  });

  it('never reads outside the folder', async () => {
    for (const url of [
      'https://acme.test/../secret',
      'https://acme.test/%2e%2e/secret',
      'https://acme.test/missing',
      'not a url',
    ]) {
      await expect(reader.page(url)).rejects.toBeInstanceOf(PageError);
    }
    expect(await reader.mx('..')).toBe(false);
  });
});
