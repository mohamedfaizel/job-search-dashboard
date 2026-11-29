import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompanyBoardsClient } from './company-boards.client';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, statusText: status === 404 ? 'Not Found' : 'OK' });

describe('CompanyBoardsClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('looks a Greenhouse board up on the EU server when the main one has none', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({}, 404))
      .mockResolvedValueOnce(json({ jobs: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      new CompanyBoardsClient().postings({ ats: 'greenhouse', slug: 'parloa' }),
    ).resolves.toEqual([]);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      'https://boards-api.greenhouse.io/v1/boards/parloa/jobs?content=true',
      'https://boards-api.eu.greenhouse.io/v1/boards/parloa/jobs?content=true',
    ]);
  });

  it('says 404 when neither server has the board', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json({}, 404)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      new CompanyBoardsClient().postings({ ats: 'lever', slug: 'nobody' }),
    ).rejects.toThrow('404 Not Found');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      'https://api.eu.lever.co/v0/postings/nobody?mode=json',
    );
  });

  it('keeps the 404 when the EU server cannot be reached', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({}, 404))
      .mockRejectedValueOnce(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      new CompanyBoardsClient().postings({ ats: 'greenhouse', slug: 'nobody' }),
    ).rejects.toThrow('404 Not Found');
  });

  it('does not retry Ashby, which has one server', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({}, 404));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      new CompanyBoardsClient().postings({ ats: 'ashby', slug: 'nobody' }),
    ).rejects.toThrow('404');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads a Personio feed and says 404 when the company has none', async () => {
    const xml = '<workzag-jobs><position><id>7</id><name>Dev</name></position></workzag-jobs>';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(xml))
        .mockResolvedValueOnce(new Response('<html>Personio</html>')),
    );
    const client = new CompanyBoardsClient();
    await expect(client.postings({ ats: 'personio', slug: 'acme' })).resolves.toMatchObject([
      { id: '7', url: 'https://acme.jobs.personio.de/job/7' },
    ]);
    await expect(client.postings({ ats: 'personio', slug: 'nobody' })).rejects.toThrow('404');
  });

  it('pages through SmartRecruiters and reads the text of each posting', async () => {
    const page = (from: number, count: number) =>
      json({
        totalFound: 150,
        content: Array.from({ length: count }, (_, i) => ({ id: String(from + i), name: 'Dev' })),
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page(0, 100))
      .mockResolvedValueOnce(page(100, 50))
      .mockResolvedValueOnce(json({ jobAd: { sections: { a: { text: 'Hello' } } } }))
      .mockResolvedValueOnce(json({}, 404));
    vi.stubGlobal('fetch', fetchMock);
    const client = new CompanyBoardsClient();
    const board = { ats: 'smartrecruiters' as const, slug: 'sixt' };

    const postings = await client.postings(board);
    expect(postings).toHaveLength(150);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('offset=100');

    const texted = await client.withText(board, postings.slice(0, 2));
    expect(texted.map((p) => p.description)).toEqual(['Hello', null]);
  });

  it('reads Recruitee', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ offers: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      new CompanyBoardsClient().postings({ ats: 'recruitee', slug: 'chaos' }),
    ).resolves.toEqual([]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://chaos.recruitee.com/api/offers/');
  });
});
