import { countFilters, DEFAULT_QUERY, sortFor, withQuery } from './jobQuery';

describe('job sort and filters', () => {
  it('sorts newest first by default, and by each column', () => {
    expect(sortFor(DEFAULT_QUERY)).toEqual({ field: 'POSTED_AT', direction: 'DESC' });
    expect(sortFor({ ...DEFAULT_QUERY, sort: 'fit' })).toEqual({ field: 'FIT', direction: 'DESC' });
    expect(sortFor({ ...DEFAULT_QUERY, sort: 'title' })).toEqual({
      field: 'TITLE',
      direction: 'ASC',
    });
  });

  it('adds nothing when no filter is on', () => {
    expect(withQuery({ search: 'sql' }, DEFAULT_QUERY)).toEqual({ search: 'sql' });
    expect(countFilters(DEFAULT_QUERY)).toBe(0);
  });

  it('adds Fit, workplaces and "posted within", counted from the hour', () => {
    const now = Date.parse('2026-12-15T10:42:00.000Z');
    const query = {
      sort: 'newest',
      minFit: 70,
      postedDays: 3,
      workplaces: ['REMOTE'],
      languages: ['en'],
    } as const;
    expect(withQuery({}, { ...query, workplaces: ['REMOTE'], languages: ['en'] }, now)).toEqual({
      minFit: 70,
      workplaces: ['REMOTE'],
      languages: ['en'],
      postedAfter: '2026-12-12T10:00:00.000Z',
    });
    // "Showing" and "Language" have their own chips, so they are not counted on Filters.
    expect(countFilters({ ...query, workplaces: ['REMOTE', 'HYBRID'], languages: ['en'] })).toBe(3);
  });
});
