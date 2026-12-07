import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BRAVE_RESULTS,
  BraveClient,
  BraveError,
  personFromResult,
  problemOf,
  profileLink,
  searchName,
  webPeople,
} from './brave.client';

const anna = {
  title: 'Anna <strong>Beispiel</strong> – Talent Acquisition Partner – Nordlicht | LinkedIn',
  url: 'https://de.linkedin.com/in/anna-beispiel?trk=x#top',
  description: 'Recruiting at Nordlicht',
};

describe('profileLink', () => {
  it('keeps only https LinkedIn profiles, without tracking', () => {
    expect(profileLink(anna.url)).toBe('https://de.linkedin.com/in/anna-beispiel');
    expect(profileLink('https://linkedin.com/in/x')).toBe('https://linkedin.com/in/x');
    expect(profileLink('https://www.linkedin.com/company/nordlicht')).toBeNull();
    expect(profileLink('https://www.linkedin.com/posts/anna')).toBeNull();
    expect(profileLink('http://www.linkedin.com/in/anna')).toBeNull();
    expect(profileLink('https://evil-linkedin.com/in/anna')).toBeNull();
    expect(profileLink('https://linkedin.com.evil.de/in/anna')).toBeNull();
    expect(profileLink('not a link')).toBeNull();
    expect(profileLink(null)).toBeNull();
  });
});

describe('personFromResult', () => {
  it('reads the name and title from the result title, without the <strong> marks', () => {
    expect(personFromResult(anna)).toEqual({
      name: 'Anna Beispiel',
      nameKey: 'anna beispiel',
      title: 'Talent Acquisition Partner – Nordlicht',
      url: 'https://de.linkedin.com/in/anna-beispiel',
      roleKind: 'RECRUITER',
    });
  });

  it('keeps a person with no title, and cuts a name with letters after a comma', () => {
    expect(
      personFromResult({
        title: 'Jonas Muster, MBA | LinkedIn',
        url: 'https://www.linkedin.com/in/j',
      }),
    ).toMatchObject({ name: 'Jonas Muster', title: null, roleKind: 'OTHER' });
    expect(
      personFromResult({
        title: 'Lea Probe - Head of Backend &amp; Data - Nordlicht · LinkedIn',
        url: 'https://www.linkedin.com/in/lea',
      }),
    ).toMatchObject({ title: 'Head of Backend & Data – Nordlicht', roleKind: 'HIRING_LEAD' });
  });

  it('drops results that are not one person', () => {
    const url = 'https://www.linkedin.com/in/x';
    expect(personFromResult({ title: 'Nordlicht', url })).toBeNull();
    expect(personFromResult({ title: '10 jobs at Nordlicht Software GmbH', url })).toBeNull();
    expect(personFromResult({ title: 'LinkedIn Top Voice', url })).toBeNull();
    expect(personFromResult({ title: 'A B C D E – Lead', url })).toBeNull();
    expect(personFromResult({ title: null, url })).toBeNull();
    expect(personFromResult({ title: 'Anna Beispiel', url: 'https://example.com' })).toBeNull();
  });
});

describe('webPeople', () => {
  it('keeps each person once, in order, at most BRAVE_RESULTS', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      title: `Person ${'abcdefghijklmnopqrstuvwxyz'.charAt(i % 26)}${i >= 26 ? 'x' : ''} – Recruiter`,
      url: `https://www.linkedin.com/in/p${i}`,
    }));
    const people = webPeople([anna, anna, ...many]);
    expect(people).toHaveLength(BRAVE_RESULTS);
    expect(people[0]?.name).toBe('Anna Beispiel');
    expect(webPeople(null)).toEqual([]);
  });
});

describe('searchName', () => {
  it('drops the legal ending and quotes', () => {
    expect(searchName('Nordlicht Software GmbH & Co. KG')).toBe('Nordlicht Software');
    expect(searchName('"Acme" AG')).toBe('Acme');
    expect(searchName(' GmbH ')).toBe('GmbH');
  });
});

describe('problemOf', () => {
  const res = (status: number, body?: unknown) =>
    new Response(body === undefined ? 'oops' : JSON.stringify(body), { status });
  it('turns Brave errors into our problems', async () => {
    expect(await problemOf(res(401))).toBe('KEY_INVALID');
    expect(await problemOf(res(403))).toBe('KEY_INVALID');
    expect(await problemOf(res(422))).toBe('KEY_INVALID');
    expect(await problemOf(res(402))).toBe('NO_CREDITS');
    expect(await problemOf(res(429, { error: { code: 'QUOTA_LIMITED' } }))).toBe('NO_CREDITS');
    expect(await problemOf(res(429, { error: { code: 'RATE_LIMITED' } }))).toBe('BUSY');
    expect(await problemOf(res(429))).toBe('BUSY');
    expect(await problemOf(res(500))).toBe('UNREACHABLE');
  });
});

describe('BraveClient', () => {
  afterEach(() => vi.unstubAllGlobals());
  const client = (url?: string) =>
    new BraveClient(new ConfigService(url ? { BRAVE_API_URL: `${url}/` } : {}));

  it('sends the key in a header and asks for LinkedIn profiles at the company', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ web: { results: [anna] } })));
    vi.stubGlobal('fetch', fetch);
    const people = await client().linkedInPeople('brave-key', 'Nordlicht Software GmbH');
    expect(people.map((p) => p.name)).toEqual(['Anna Beispiel']);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://api.search.brave.com/res/v1/web/search');
    expect(parsed.searchParams.get('q')).toMatch(/^site:linkedin\.com\/in "Nordlicht Software" \(/);
    expect(parsed.searchParams.get('count')).toBe(String(BRAVE_RESULTS * 2));
    expect(url).not.toContain('brave-key');
    expect(init.headers).toMatchObject({ 'X-Subscription-Token': 'brave-key' });
  });

  it('uses BRAVE_API_URL and copes with an empty answer', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({})));
    vi.stubGlobal('fetch', fetch);
    expect(await client('http://brave.test').search('k', 'q', 1)).toEqual([]);
    expect(String(fetch.mock.calls[0]?.[0])).toMatch(/^http:\/\/brave\.test\/web\/search\?/);
  });

  it('turns errors and network failures into BraveError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no', { status: 422 })));
    await expect(client().search('k', 'q')).rejects.toEqual(new BraveError('KEY_INVALID'));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(client().search('k', 'q')).rejects.toMatchObject({ problem: 'UNREACHABLE' });
  });
});
