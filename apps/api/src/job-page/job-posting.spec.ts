import { describe, expect, it } from 'vitest';
import {
  draftFromAnswer,
  isBlockedHost,
  jobFromHints,
  jobFromHtml,
  jobFromJsonLd,
  looksLikePlace,
  pageText,
  readTabTitle,
  workplaceIn,
} from './job-posting';

const ld = (data: unknown) =>
  `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>x</body></html>`;

describe('jobFromJsonLd', () => {
  it('reads a schema.org JobPosting', () => {
    const html = ld({
      '@context': 'https://schema.org',
      '@type': 'JobPosting',
      title: 'Data Engineer (m/w/d)',
      hiringOrganization: { '@type': 'Organization', name: 'Example GmbH' },
      jobLocation: { address: { addressLocality: 'München', addressCountry: 'DE' } },
      description: '<p>Build pipelines.</p><ul><li>Python</li></ul>',
    });
    expect(jobFromJsonLd(html, 'https://jobs.example.com/1')).toEqual({
      title: 'Data Engineer (m/w/d)',
      companyName: 'Example GmbH',
      url: 'https://jobs.example.com/1',
      city: 'München',
      countryCode: 'DE',
      workplace: null,
      description: 'Build pipelines.\n\nPython',
    });
  });

  it('finds it inside @graph and arrays, with country names and remote jobs', () => {
    const html = ld({
      '@graph': [
        { '@type': 'WebPage' },
        {
          '@type': ['JobPosting'],
          title: 'Analyst',
          hiringOrganization: 'Acme',
          jobLocationType: 'TELECOMMUTE',
          jobLocation: [{ address: [{ addressCountry: { name: 'Germany' } }] }],
        },
      ],
    });
    const job = jobFromJsonLd(html, 'https://x.example');
    expect(job).toMatchObject({ title: 'Analyst', companyName: 'Acme', workplace: 'REMOTE' });
    expect(job?.countryCode).toBe('DE');
  });

  it('is null without a posting, with broken JSON, or without a company', () => {
    expect(jobFromJsonLd('<p>hi</p>', 'u')).toBeNull();
    expect(jobFromJsonLd('<script type="application/ld+json">{oops</script>', 'u')).toBeNull();
    expect(jobFromJsonLd(ld({ '@type': 'JobPosting', title: 'A' }), 'u')).toBeNull();
  });
});

describe('isBlockedHost', () => {
  it('blocks boards that forbid apps, with sub-domains', () => {
    expect(isBlockedHost('www.linkedin.com')).toBe(true);
    expect(isBlockedHost('de.indeed.com')).toBe(true);
    expect(isBlockedHost('www.stepstone.de')).toBe(true);
    expect(isBlockedHost('careers.siemens.com')).toBe(false);
    expect(isBlockedHost('notlinkedin.com')).toBe(false);
  });
});

describe('draftFromAnswer', () => {
  it('reads the AI JSON, also with text around it', () => {
    const answer =
      'Here it is: {"title":"BI Developer","company":"Acme","city":"Köln","country":"de","workplace":"hybrid","description":"Do BI."}';
    expect(draftFromAnswer(answer, 'https://a.example')).toEqual({
      title: 'BI Developer',
      companyName: 'Acme',
      url: 'https://a.example',
      city: 'Köln',
      countryCode: 'DE',
      workplace: 'HYBRID',
      description: 'Do BI.',
    });
  });

  it('is null when the page was not a job', () => {
    expect(draftFromAnswer('{"title": null}', 'u')).toBeNull();
    expect(draftFromAnswer('no json', 'u')).toBeNull();
  });
});

describe('pageText', () => {
  it('drops scripts and cuts long pages', () => {
    const html = `<head><title>t</title></head><body><script>var a=1</script><p>${'a'.repeat(50)}</p></body>`;
    expect(pageText(html, 20)).toBe('a'.repeat(20));
  });
});

describe('free reading (no AI)', () => {
  it('reads title, company and place out of the usual tab titles', () => {
    expect(readTabTitle('Acme hiring Data Analyst in Berlin, Germany | LinkedIn')).toEqual({
      title: 'Data Analyst',
      company: 'Acme',
      place: 'Berlin, Germany',
    });
    expect(readTabTitle('Data Analyst (m/w/d) bei Nordlicht GmbH in Hamburg | StepStone')).toEqual({
      title: 'Data Analyst (m/w/d)',
      company: 'Nordlicht GmbH',
      place: 'Hamburg',
    });
    expect(readTabTitle('QA Engineer at Elbtal Health')).toMatchObject({
      title: 'QA Engineer',
      company: 'Elbtal Health',
    });
    expect(readTabTitle('BI Developer - Rheinwerk Energie - Köln | Indeed.com')).toEqual({
      title: 'BI Developer',
      company: 'Rheinwerk Energie',
      place: 'Köln',
    });
    expect(readTabTitle('Data Engineer | Zalando SE | LinkedIn')).toMatchObject({
      title: 'Data Engineer',
      company: 'Zalando SE',
    });
    expect(readTabTitle('Careers')).toEqual({ title: 'Careers', company: '', place: '' });
    expect(readTabTitle('Senior AI Data Engineer - 20355 Hamburg - Indeed.com')).toEqual({
      title: 'Senior AI Data Engineer',
      company: '',
      place: '20355 Hamburg',
    });
  });

  it("prefers the job site's own boxes, and finds the workplace", () => {
    expect(
      jobFromHints({
        url: 'https://de.indeed.com/viewjob?jk=1',
        title: 'Something - Else | Indeed.com',
        heading: 'Frontend Developer (React)',
        company: 'Nordlicht Software GmbH',
        place: 'Hamburg, Deutschland',
        text: 'Your tasks: build React screens. 2 days home office.',
      }),
    ).toEqual({
      title: 'Frontend Developer (React)',
      companyName: 'Nordlicht Software GmbH',
      url: 'https://de.indeed.com/viewjob?jk=1',
      city: 'Hamburg',
      countryCode: 'DE',
      workplace: 'REMOTE',
      description: 'Your tasks: build React screens. 2 days home office.',
    });
    expect(workplaceIn('Hybrid, Berlin')).toBe('HYBRID');
    // Indeed's "Full job description" heading and a place in the company box are skipped.
    expect(
      jobFromHints({
        url: 'u',
        title: 'Senior AI Data Engineer - 20355 Hamburg - Indeed.com',
        heading: 'Vollständige Stellenbeschreibung',
        company: '20355 Hamburg',
        text: 'Ad',
      }),
    ).toMatchObject({ title: 'Senior AI Data Engineer', companyName: '', city: '20355 Hamburg' });
    expect(looksLikePlace('Remote')).toBe(true);
    expect(looksLikePlace('A&O Hostels GmbH & Co Kg')).toBe(false);
    expect(workplaceIn('Office in Berlin')).toBeNull();
  });

  it('reads a fetched page from its title, heading and og tags', () => {
    const html = `<html><head><title>Jobs</title><meta property="og:title" content="Data Analyst | Hafenblick Logistik | Jobs"><meta property="og:site_name" content="Hafenblick"></head><body><h1>Data Analyst (m/w/d)</h1><p>Remote possible.</p></body></html>`;
    expect(jobFromHtml(html, 'https://jobs.example/1')).toMatchObject({
      title: 'Data Analyst (m/w/d)',
      companyName: 'Hafenblick Logistik',
      workplace: 'REMOTE',
    });
    const bare =
      '<html><head><meta property="og:site_name" content="Acme"></head><body></body></html>';
    expect(jobFromHtml(bare, 'u')).toMatchObject({
      title: '',
      companyName: 'Acme',
      description: null,
    });
  });
});
