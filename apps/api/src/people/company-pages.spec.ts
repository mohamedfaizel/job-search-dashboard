import { describe, expect, it } from 'vitest';
import {
  findPageLinks,
  peopleFromCareerPage,
  peopleFromImpressum,
  peopleFromTeamPage,
  siteOrigin,
} from './company-pages';
import { quoteFound } from './quote';

describe('siteOrigin', () => {
  it('keeps only scheme and host', () => {
    expect(siteOrigin('acme.de/about')).toBe('https://acme.de');
    expect(siteOrigin('http://www.acme.de/x?y=1')).toBe('http://www.acme.de');
    expect(siteOrigin('  ')).toBeNull();
  });
});

describe('findPageLinks', () => {
  it('finds Impressum, team and career links on the same site only', () => {
    const html = `
      <a href="/impressum">Impressum</a>
      <a href='https://www.acme.de/ueber-uns/team'>Unser Team</a>
      <a href="/karriere#top">Karriere</a>
      <a href="https://other.example/team">Partner team</a>
      <a href="mailto:x@acme.de">Mail</a>`;
    const links = findPageLinks(html, 'https://acme.de/');
    expect(links.get('IMPRESSUM')).toEqual(['https://acme.de/impressum']);
    expect(links.get('TEAM')).toEqual(['https://www.acme.de/ueber-uns/team']);
    expect(links.get('CAREER')).toEqual(['https://acme.de/karriere']);
  });

  it('tries the usual Impressum address when none is linked', () => {
    expect(findPageLinks('<p>Hi</p>', 'https://acme.de/').get('IMPRESSUM')).toEqual([
      'https://acme.de/impressum',
    ]);
  });
});

describe('peopleFromImpressum', () => {
  it('reads the legal representatives as LEGAL contacts', () => {
    const html =
      '<p>Acme GmbH<br>Musterstraße 1</p><p>Geschäftsführer: Max Muster, Erika Beispiel</p>';
    const people = peopleFromImpressum(html, 'Acme GmbH');
    expect(people.map((p) => [p.name, p.roleKind, p.title])).toEqual([
      ['Max Muster', 'LEGAL', 'Geschäftsführer'],
      ['Erika Beispiel', 'LEGAL', 'Geschäftsführer'],
    ]);
    expect(quoteFound(people[0]!.quote, 'Geschäftsführer: Max Muster, Erika Beispiel')).toBe(true);
  });

  it('reads names on the line under the label', () => {
    const people = peopleFromImpressum('Vertreten durch:\nDr. Jana Klein', 'Acme');
    expect(people[0]).toMatchObject({ name: 'Dr. Jana Klein', roleKind: 'LEGAL' });
  });
});

describe('peopleFromTeamPage', () => {
  it('takes names that have a role, and only their own email', () => {
    const html = `<h3>Anna Schmidt</h3><p>Head of Engineering</p><p>anna.schmidt@acme.de</p>
      <h3>Tom Weber</h3><p>Talent Acquisition Partner</p>
      <h3>Lisa Braun</h3><p>Loves hiking</p>`;
    const people = peopleFromTeamPage(html, 'Acme');
    expect(people.map((p) => [p.name, p.roleKind, p.email])).toEqual([
      ['Anna Schmidt', 'HIRING_LEAD', 'anna.schmidt@acme.de'],
      ['Tom Weber', 'RECRUITER', null],
    ]);
  });
});

describe('peopleFromCareerPage', () => {
  it('reads the contact like a job ad, with the role from the title', () => {
    const people = peopleFromCareerPage('Dein Kontakt: Mia Wolf, Recruiterin', 'Acme');
    expect(people[0]).toMatchObject({ name: 'Mia Wolf', roleKind: 'RECRUITER' });
  });
});
