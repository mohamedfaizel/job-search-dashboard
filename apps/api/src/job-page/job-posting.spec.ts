import { describe, expect, it } from 'vitest';
import { draftFromAnswer, isBlockedHost, jobFromJsonLd, pageText } from './job-posting';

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
