import { MAX_TITLES, similarTitles, splitTitles } from './titleIdeas';

describe('title ideas', () => {
  it('splits a typed list', () => {
    expect(splitTitles(' Backend Developer, ,Java Entwickler ')).toEqual([
      'Backend Developer',
      'Java Entwickler',
    ]);
    expect(MAX_TITLES).toBe(5);
  });

  it('suggests the rest of a group, without the titles you have', () => {
    const ideas = similarTitles(['backend developer (m/w/d)']);
    expect(ideas).toContain('Backend-Entwickler');
    expect(ideas).not.toContain('Backend Developer');
  });

  it('finds a group from a longer title', () => {
    expect(similarTitles(['Senior Java Developer'])).toContain('Java-Entwickler');
  });

  it('suggests nothing for an unknown title', () => {
    expect(similarTitles(['Zookeeper'])).toEqual([]);
  });
});
