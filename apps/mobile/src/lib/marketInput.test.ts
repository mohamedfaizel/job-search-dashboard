import type { MarketForm } from './marketInput';
import { DEFAULT_MARKET, marketInput, marketProblem, marketSavedInput } from './marketInput';

const form = (over: Partial<MarketForm>): MarketForm => ({
  ...DEFAULT_MARKET,
  titles: ['Data Analyst'],
  ...over,
});

describe('Job Market search input', () => {
  it('searches the free boards without skills', () => {
    expect(marketInput(form({ skills: ['SQL'], locations: ['Berlin'] }))).toEqual({
      source: 'ARBEITSAGENTUR',
      extraSources: ['ARBEITNOW'],
      titles: ['Data Analyst'],
      locations: ['Berlin'],
      maxAgeDays: 7,
      pageSize: 25,
      maxPages: 1,
      onlyNew: true,
    });
  });

  it('puts JobsPipe first and sends skills to it', () => {
    const input = marketInput(form({ sources: ['ARBEITNOW', 'JOBHUNTER'], skills: ['SQL'] }));
    expect(input.source).toBeUndefined();
    expect(input.extraSources).toEqual(['ARBEITNOW']);
    expect(input.skills).toEqual(['SQL']);
  });

  it('looks in Germany for JSearch and Adzuna, one page of 10 for JSearch alone', () => {
    expect(marketInput(form({ sources: ['JSEARCH'] }))).toMatchObject({
      source: 'JSEARCH',
      countryCodes: ['DE'],
      pageSize: 10,
    });
  });

  it('sends the career pages when they are ticked, and names a saved search', () => {
    expect(
      marketSavedInput(' Mine ', form({ sources: ['COMPANY_BOARDS'], boards: ['lever:n26'] })),
    ).toMatchObject({ name: 'Mine', source: 'COMPANY_BOARDS', boards: ['lever:n26'] });
  });

  it('says what is missing', () => {
    expect(marketProblem(form({ titles: [] }))).toBe('titles');
    expect(marketProblem(form({ sources: [] }))).toBe('sources');
    expect(marketProblem(form({ sources: ['COMPANY_BOARDS'] }))).toBe('boards');
    expect(marketProblem(form({}))).toBeNull();
  });
});
