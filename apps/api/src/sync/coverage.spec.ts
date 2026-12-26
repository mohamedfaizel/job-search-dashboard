import { describe, expect, it } from 'vitest';
import {
  adzunaCode,
  byCoverage,
  covers,
  NEARBY_ONLY_WARNING,
  THEJOBSAPI_ONLY_WARNING,
} from './coverage';
import { ImportSource } from './import-source';

describe('which boards have jobs in a country', () => {
  it('lets every board run when no country is picked', () => {
    for (const source of Object.values(ImportSource)) {
      expect(covers(source, undefined)).toBe(true);
      expect(covers(source, [' '])).toBe(true);
    }
  });

  it('keeps the no-key boards to Germany and nearby', () => {
    expect(covers(ImportSource.ARBEITSAGENTUR, ['de'])).toBe(true);
    expect(covers(ImportSource.ARBEITSAGENTUR, ['AT'])).toBe(false);
    expect(covers(ImportSource.ARBEITNOW, ['CH'])).toBe(true);
    expect(covers(ImportSource.ARBEITNOW, ['BH'])).toBe(false);
  });

  it('knows Adzuna’s countries, with the UK as "gb"', () => {
    expect(adzunaCode('UK')).toBe('gb');
    expect(covers(ImportSource.ADZUNA, ['UK'])).toBe(true);
    expect(covers(ImportSource.ADZUNA, ['BH'])).toBe(false);
  });

  it('lets the keyed worldwide boards search anywhere', () => {
    expect(covers(ImportSource.JOBHUNTER, ['BH'])).toBe(true);
    expect(covers(ImportSource.JSEARCH, ['BH'])).toBe(true);
    expect(covers(ImportSource.COMPANY_BOARDS, ['BH'])).toBe(true);
  });

  it('splits a search’s boards and says when a no-key board was left out', () => {
    expect(
      byCoverage([ImportSource.JSEARCH, ImportSource.ARBEITNOW, ImportSource.ADZUNA], ['BH']),
    ).toEqual({
      run: [ImportSource.JSEARCH],
      nearbyLeftOut: true,
      warnings: [NEARBY_ONLY_WARNING],
    });
    expect(byCoverage([ImportSource.JSEARCH, ImportSource.ADZUNA], ['BH'])).toEqual({
      run: [ImportSource.JSEARCH],
      nearbyLeftOut: false,
      warnings: [],
    });
  });

  it('runs The Jobs API only in its five countries, and says when it was left out', () => {
    expect(covers(ImportSource.THEJOBSAPI, ['UK'])).toBe(true);
    expect(covers(ImportSource.THEJOBSAPI, ['BH', 'au'])).toBe(true);
    expect(covers(ImportSource.THEJOBSAPI, ['BH'])).toBe(false);
    expect(byCoverage([ImportSource.THEJOBSAPI, ImportSource.JOBHUNTER], ['BH'])).toEqual({
      run: [ImportSource.JOBHUNTER],
      nearbyLeftOut: false,
      warnings: [THEJOBSAPI_ONLY_WARNING],
    });
  });
});
