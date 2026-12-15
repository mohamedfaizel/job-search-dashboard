import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArbeitsagenturClient, SEARCH_PATH } from './arbeitsagentur.client';

const config = (url?: string) => ({ get: () => url }) as unknown as ConfigService;

function stubFetch(status: number, body: unknown = {}) {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const calledUrl = (fetchMock: ReturnType<typeof stubFetch>) =>
  new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));

afterEach(() => vi.unstubAllGlobals());

describe('ArbeitsagenturClient', () => {
  it('searches the app address, because the old /pc/v4/jobs answers 403', async () => {
    const fetchMock = stubFetch(200, { stellenangebote: [{ refnr: '1-2-S' }] });
    const res = await new ArbeitsagenturClient(config()).search({
      what: 'Softwareentwickler',
      where: 'Berlin',
      days: 7,
      page: 1,
      size: 5,
      workTime: ['vz', 'ho'],
    });

    const url = calledUrl(fetchMock);
    expect(SEARCH_PATH).toBe('/pc/v4/app/jobs');
    expect(url.origin + url.pathname).toBe(
      'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/app/jobs',
    );
    expect(url.searchParams.get('was')).toBe('Softwareentwickler');
    expect(url.searchParams.get('wo')).toBe('Berlin');
    expect(url.searchParams.get('arbeitszeit')).toBe('vz;ho');
    expect(res.stellenangebote).toHaveLength(1);
  });

  it('sends the public key and uses a set address without a trailing slash', async () => {
    const fetchMock = stubFetch(200, {});
    await new ArbeitsagenturClient(config('http://ba.test/')).detail('1-2-S');

    const url = calledUrl(fetchMock);
    expect(url.href).toBe(
      `http://ba.test/pc/v4/jobdetails/${encodeURIComponent(Buffer.from('1-2-S').toString('base64'))}`,
    );
    const init = (fetchMock.mock.calls[0] as unknown[])[1] as RequestInit;
    expect((init.headers as Record<string, string>)['X-API-Key']).toBe('jobboerse-jobsuche');
  });

  it('says the board is down, with the status, when it refuses', async () => {
    stubFetch(403);
    await expect(
      new ArbeitsagenturClient(config()).search({ what: 'x', days: 1, page: 1, size: 1 }),
    ).rejects.toThrow('(403)');
  });
});
