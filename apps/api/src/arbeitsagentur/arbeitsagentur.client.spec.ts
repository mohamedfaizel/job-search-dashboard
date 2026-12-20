import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArbeitsagenturClient, SEARCH_PATH, toDetail, toListing } from './arbeitsagentur.client';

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
  it('searches the v6 address, because the old v4 addresses answer 403', async () => {
    const fetchMock = stubFetch(200, {
      maxErgebnisse: 1,
      ergebnisliste: [
        {
          referenznummer: '10001-123-S',
          stellenangebotsTitel: 'Softwareentwickler (m/w/d)',
          hauptberuf: 'Softwareentwickler/in',
          firma: 'Muster GmbH',
          stellenlokationen: [
            { adresse: { ort: 'Berlin', region: 'Berlin', land: 'Deutschland' } },
          ],
          datumErsteVeroeffentlichung: '2026-12-15',
          aenderungsdatum: '2026-12-16T08:00:00',
          externeURL: 'https://muster.example/job',
        },
      ],
    });
    const res = await new ArbeitsagenturClient(config()).search({
      what: 'Softwareentwickler',
      where: 'Berlin',
      days: 7,
      page: 1,
      size: 5,
      workTime: ['vz', 'ho'],
    });

    const url = calledUrl(fetchMock);
    expect(SEARCH_PATH).toBe('/pc/v6/jobs');
    expect(url.origin + url.pathname).toBe(
      'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs',
    );
    expect(url.searchParams.get('was')).toBe('Softwareentwickler');
    expect(url.searchParams.get('wo')).toBe('Berlin');
    expect(url.searchParams.get('arbeitszeit')).toBe('vz;ho');
    expect(res.maxErgebnisse).toBe(1);
    expect(res.stellenangebote).toEqual([
      {
        refnr: '10001-123-S',
        titel: 'Softwareentwickler (m/w/d)',
        beruf: 'Softwareentwickler/in',
        arbeitgeber: 'Muster GmbH',
        arbeitsort: { ort: 'Berlin', region: 'Berlin', land: 'Deutschland' },
        aktuelleVeroeffentlichungsdatum: '2026-12-15',
        modifikationsTimestamp: '2026-12-16T08:00:00',
        externeUrl: 'https://muster.example/job',
      },
    ]);
  });

  it('still reads an answer in the old shape, and an empty one', async () => {
    stubFetch(200, { stellenangebote: [{ refnr: '1-2-S', titel: 'Dev', arbeitgeber: 'A' }] });
    const client = new ArbeitsagenturClient(config());
    const old = await client.search({ what: 'x', days: 1, page: 1, size: 1 });
    expect(old.stellenangebote).toEqual([{ refnr: '1-2-S', titel: 'Dev', arbeitgeber: 'A' }]);

    stubFetch(200, {});
    const empty = await client.search({ what: 'x', days: 1, page: 1, size: 1 });
    expect(empty.stellenangebote).toEqual([]);
  });

  it('maps a v6 item without a place, and a detail with the new names', () => {
    expect(toListing({ referenznummer: '9-S' })).toMatchObject({
      refnr: '9-S',
      arbeitsort: undefined,
    });
    expect(
      toDetail({ stellenangebotsBeschreibung: 'Text', stellenangebotsTitel: 'T', firma: 'F' }),
    ).toEqual({ stellenbeschreibung: 'Text', titel: 'T', arbeitgeber: 'F' });
    expect(toDetail({ stellenbeschreibung: 'Old', titel: 'O', arbeitgeber: 'A' })).toEqual({
      stellenbeschreibung: 'Old',
      titel: 'O',
      arbeitgeber: 'A',
    });
  });

  it('reads the full ad with its new field names', async () => {
    stubFetch(200, { stellenangebotsBeschreibung: 'Wir suchen dich.', firma: 'Muster GmbH' });
    const detail = await new ArbeitsagenturClient(config()).detail('1-2-S');
    expect(detail.stellenbeschreibung).toBe('Wir suchen dich.');
    expect(detail.arbeitgeber).toBe('Muster GmbH');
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
