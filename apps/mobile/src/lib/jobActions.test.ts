import { bookmarkState, filterFor, isHiddenView } from './jobActions';

describe('filterFor', () => {
  it('asks for everything on All with no words', () => {
    expect(filterFor('all', '  ', null)).toEqual({});
  });

  it('adds the words you typed, trimmed', () => {
    expect(filterFor('all', ' data ', null)).toEqual({ search: 'data' });
  });

  it('asks for jobs added since your last visit on New', () => {
    expect(filterFor('new', '', '2026-12-01T00:00:00.000Z')).toEqual({
      createdAfter: '2026-12-01T00:00:00.000Z',
    });
    // Before your first visit, New is everything.
    expect(filterFor('new', '', null)).toEqual({});
  });

  it('maps Bookmarked, Skipped and Hidden to the API filters', () => {
    expect(filterFor('saved', 'sql', null)).toEqual({
      search: 'sql',
      applicationStatuses: ['SAVED'],
    });
    expect(filterFor('skipped', '', null)).toEqual({ skipped: true });
    expect(filterFor('hidden', '', null)).toEqual({ hidden: true });
  });
});

describe('isHiddenView', () => {
  it('is true only where hiding means bringing back', () => {
    expect(isHiddenView('skipped')).toBe(true);
    expect(isHiddenView('hidden')).toBe(true);
    expect(isHiddenView('all')).toBe(false);
    expect(isHiddenView('saved')).toBe(false);
  });
});

describe('bookmarkState', () => {
  it('tells saved, tracked and neither apart', () => {
    expect(bookmarkState({ applicationStatus: 'NONE' })).toEqual({ saved: false, tracked: false });
    expect(bookmarkState({ applicationStatus: 'SAVED' })).toEqual({ saved: true, tracked: false });
    expect(bookmarkState({ applicationStatus: 'APPLIED' })).toEqual({
      saved: false,
      tracked: true,
    });
  });
});
