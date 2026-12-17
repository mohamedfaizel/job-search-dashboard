import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HunterClient, HunterError, hunterContacts } from './hunter.client';

const anna = {
  value: 'Anna.Schmidt@acme.de',
  type: 'personal',
  first_name: 'Anna',
  last_name: 'Schmidt',
  position: 'Head of Engineering',
  sources: [
    { uri: 'javascript:alert(1)', still_on_page: true },
    { uri: 'https://acme.de/team', still_on_page: true },
  ],
  verification: { date: '2026-11-30', status: 'valid' },
};

describe('hunterContacts', () => {
  it('keeps real people with a full name, with the page Hunter found them on', () => {
    const [person, ...rest] = hunterContacts(
      [
        anna,
        { ...anna, value: 'jobs@acme.de', type: 'generic' },
        { ...anna, value: 'x@acme.de', last_name: '' },
        { ...anna, value: null },
        { ...anna, value: 'a@acme.de', first_name: '!!', last_name: '??' },
      ],
      'acme.de',
    );
    expect(rest).toEqual([]);
    expect(person).toEqual({
      name: 'Anna Schmidt',
      nameKey: 'anna schmidt',
      title: 'Head of Engineering',
      email: 'anna.schmidt@acme.de',
      roleKind: 'HIRING_LEAD',
      url: 'https://acme.de/team',
      quote:
        'Hunter.io: Anna Schmidt, Head of Engineering, anna.schmidt@acme.de · found on 2 public pages · checker: valid',
      quoteMatched: true,
      emailState: 'PROVIDER_VALID',
    });
  });

  it("says what Hunter's checker said, and links to Hunter when no page is known", () => {
    const risky = hunterContacts(
      [
        {
          ...anna,
          position: null,
          sources: null,
          verification: { status: 'accept_all' },
        },
        { ...anna, value: 'b@acme.de', last_name: 'Berg', verification: { status: 'unknown' } },
        { ...anna, value: 'c@acme.de', last_name: 'Cole', verification: null, sources: [{}] },
      ],
      'acme.de',
    );
    expect(risky[0]).toMatchObject({
      title: null,
      url: 'https://hunter.io/search/acme.de',
      quoteMatched: false,
      emailState: 'PROVIDER_RISKY',
      quote:
        'Hunter.io: Anna Schmidt, anna.schmidt@acme.de · found on 0 public pages · checker: accept_all',
    });
    expect(risky[1]?.emailState).toBe('PROVIDER_RISKY');
    expect(risky[2]).toMatchObject({ emailState: 'PUBLISHED', quoteMatched: false });
    expect(risky[2]?.quote).toContain('found on 1 public page');
    expect(hunterContacts(null, 'acme.de')).toEqual([]);
  });
});

describe('HunterClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const client = new HunterClient(new ConfigService({ HUNTER_API_URL: 'https://hunter.test/v2/' }));

  it('sends the key in a header, never in the address, and asks for people with a full name', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { domain: 'acme.de', emails: [anna] } })),
      );
    vi.stubGlobal('fetch', fetch);
    const people = await client.domainSearch('secret-key', { domain: 'acme.de' });
    expect(people.map((p) => p.name)).toEqual(['Anna Schmidt']);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://hunter.test/v2/domain-search?domain=acme.de&type=personal&required_field=full_name&limit=10',
    );
    expect(url).not.toContain('secret-key');
    expect((init.headers as Record<string, string>)['X-API-KEY']).toBe('secret-key');
  });

  it('looks up by company name when no website is known', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: null })));
    vi.stubGlobal('fetch', fetch);
    expect(await client.domainSearch('k', { company: 'Acme GmbH' })).toEqual([]);
    expect(String(fetch.mock.calls[0]?.[0])).toContain('company=Acme+GmbH');
  });

  it.each([
    [401, 'KEY_INVALID'],
    [400, 'BAD_REQUEST'],
    [403, 'RATE_LIMIT'],
    [422, 'BAD_REQUEST'],
    [429, 'NO_CREDITS'],
    [451, 'NOT_ALLOWED'],
    [500, 'UNREACHABLE'],
  ])('turns HTTP %i into %s', async (status, problem) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status })));
    await expect(client.check('k')).rejects.toEqual(new HunterError(problem as never));
  });

  it('says unreachable when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(client.check('k')).rejects.toBeInstanceOf(HunterError);
  });
});
