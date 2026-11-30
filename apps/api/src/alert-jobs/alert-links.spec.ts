import { describe, expect, it } from 'vitest';
import { alertSearchUrl } from './alert-links';
import { excludedFor, subjectMatches } from './alert-match';

describe('alert set-up links', () => {
  it("opens each board's own search with the title and city filled in", () => {
    expect(alertSearchUrl('stepstone', 'Backend Developer', 'Köln')).toBe(
      'https://www.stepstone.de/jobs/backend-developer/in-koln',
    );
    expect(alertSearchUrl('linkedin', 'Backend Developer', 'Berlin')).toBe(
      'https://www.linkedin.com/jobs/search/?keywords=Backend+Developer&location=Berlin',
    );
    expect(alertSearchUrl('indeed', 'Backend Developer', '')).toBe(
      'https://de.indeed.com/jobs?q=Backend+Developer',
    );
    expect(alertSearchUrl('xing', 'C# Developer', 'Berlin')).toBe(
      'https://www.xing.com/jobs/search?keywords=C%23+Developer&location=Berlin',
    );
    expect(alertSearchUrl('stepstone', '', '')).toBe('https://www.stepstone.de/jobs/jobs');
  });
});

describe('which saved search an alert belongs to', () => {
  const backend = { id: 1, titles: ['Backend Developer'], excludeTitles: ['Werkstudent'] };
  const web = { id: 2, titles: ['frontend'], excludeTitles: ['senior'] };

  it('knows the alert from its subject, by whole words', () => {
    expect(subjectMatches('Neue Jobs: Backend Developer in Berlin', backend.titles)).toBe(true);
    expect(subjectMatches('5 new jobs for "backend developer (m/w/d)"', backend.titles)).toBe(true);
    expect(subjectMatches('Frontend jobs in Berlin', backend.titles)).toBe(false);
    expect(subjectMatches('Frontendentwickler', web.titles)).toBe(false);
    expect(subjectMatches(undefined, web.titles)).toBe(false);
  });

  it("uses that search's skip words, or all of them when the subject names none", () => {
    expect(excludedFor('Backend Developer in Berlin', [backend, web])).toEqual(['werkstudent']);
    expect(excludedFor('Your job alert', [backend, web]).sort()).toEqual(['senior', 'werkstudent']);
    expect(excludedFor(undefined, [])).toEqual([]);
  });
});
