import { describe, expect, it } from 'vitest';
import {
  jobPageUrl,
  neverRead,
  pageBodyText,
  pageLinks,
  postingData,
  websiteFromLinks,
} from './job-page';

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe('job pages', () => {
  it('never opens job boards or social sites, on any country domain', () => {
    expect(neverRead('https://de.linkedin.com/jobs/view/1')).toBe(true);
    expect(neverRead('https://www.indeed.de/viewjob')).toBe(true);
    expect(neverRead('https://www.stepstone.de/stellenangebote--1.html')).toBe(true);
    expect(neverRead('https://www.arbeitsagentur.de/jobsuche/jobdetail/1')).toBe(true);
    expect(neverRead('mailto:jobs@acme.de')).toBe(true);
    expect(neverRead('not a link')).toBe(true);
    expect(neverRead('https://acme.jobs.personio.de/job/1')).toBe(false);
    expect(neverRead('https://acme.de/karriere/1')).toBe(false);
  });

  it("opens the employer's own page of an Arbeitsagentur job, else the job's link", () => {
    expect(
      jobPageUrl({
        url: 'https://www.arbeitsagentur.de/jobsuche/jobdetail/1',
        raw: { externeUrl: ' https://acme.de/stellen/1 ' },
      }),
    ).toBe('https://acme.de/stellen/1');
    expect(jobPageUrl({ url: 'https://www.arbeitsagentur.de/jobsuche/jobdetail/1', raw: {} })).toBe(
      null,
    );
    expect(jobPageUrl({ url: 'https://boards.greenhouse.io/acme/jobs/1', raw: null })).toBe(
      'https://boards.greenhouse.io/acme/jobs/1',
    );
    expect(jobPageUrl({ url: null, raw: { externeUrl: 42 } })).toBeNull();
  });

  it('takes a website only when its host holds the company name', () => {
    const links = [
      'https://www.personio.de/',
      'https://www.linkedin.com/company/acme',
      'https://shop.example/',
      'https://karriere.mueller-logistik.de/jobs',
    ];
    expect(websiteFromLinks('Müller Logistik GmbH', links)).toBe('https://mueller-logistik.de');
    expect(websiteFromLinks('Deutsche Bahn AG', ['https://www.deutschebahn.com/de'])).toBe(
      'https://deutschebahn.com',
    );
    expect(websiteFromLinks('Acme GmbH', ['https://www.acme.co.uk/'])).toBe('https://acme.co.uk');
    expect(websiteFromLinks('Acme GmbH', ['https://shop.example/', 'ftp://acme.de'])).toBeNull();
    // A name of generic words only: nothing to match, so nothing is guessed.
    expect(websiteFromLinks('Services GmbH', ['https://services.de'])).toBeNull();
  });

  it('reads the JobPosting data: the full ad and the employer website', () => {
    const html =
      '<script type="application/ld+json">{ broken</script>' +
      ld({ '@type': 'Organization', name: 'Acme' }) +
      ld({
        '@graph': [
          { '@type': 'WebPage' },
          {
            '@type': ['JobPosting'],
            description: '<p>Kontakt:</p><p>Anna Schmidt</p>',
            hiringOrganization: {
              sameAs: ['https://www.linkedin.com/company/acme', 'https://careers.acme.de/'],
            },
          },
        ],
      });
    const data = postingData(html);
    expect(data.website).toBe('https://acme.de');
    expect(data.text).toContain('Anna Schmidt');

    expect(postingData(ld([{ '@type': 'JobPosting', hiringOrganization: 'Acme' }]))).toEqual({
      text: '',
      website: null,
    });
    expect(postingData('<p>no data</p>')).toEqual({ text: '', website: null });
    expect(postingData(ld({ '@type': 'JobPosting', hiringOrganization: { url: 7 } })).website).toBe(
      null,
    );
    const huge = `<script type="application/ld+json">${' '.repeat(200_001)}</script>`;
    expect(postingData(huge)).toEqual({ text: '', website: null });
  });

  it('leaves out menus, header, footer and scripts, but keeps the ad', () => {
    const html =
      '<header>Kontakt</header><nav class="x">Karriere Portal</nav><navigation-bar>Keep me</navigation-bar>' +
      '<main><p>Ihre Ansprechpartnerin: Julia Brandt</p></main><script>var a=1</script>' +
      '<footer>Impressum</footer><aside>Ads<';
    const text = pageBodyText(html);
    expect(text).toContain('Julia Brandt');
    expect(text).toContain('Keep me');
    expect(text).not.toContain('Karriere Portal');
    expect(text).not.toContain('Impressum');
  });

  it('lists the links of a page as full addresses', () => {
    expect(
      pageLinks('<a href="/about">About</a><a href="https://acme.de">Home</a>', 'https://x.de/job'),
    ).toEqual(['https://x.de/about', 'https://acme.de/']);
  });
});
