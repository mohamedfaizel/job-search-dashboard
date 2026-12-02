import { describe, expect, it } from 'vitest';
import { parseAlertMail, senderBoard } from './alert-mail';
import { htmlToText, mailText } from './gmail.client';

// Made-up emails in the layouts the boards use. Never real mail.
const LINKEDIN = `Your job alert for frontend developer in Berlin
12 new jobs match your preferences.

Frontend Developer
Acme Labs
Berlin, Berlin, Germany (Hybrid)
€60K - €75K / year
Fast growing
View job: https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=abc

Senior React Engineer
Nordwind GmbH
Hamburg, Germany
This company is actively hiring
View job: https://www.linkedin.com/comm/jobs/view/4012345679/?trackingId=def

See all jobs https://www.linkedin.com/comm/jobs/search?keywords=frontend
Manage alerts: https://www.linkedin.com/comm/jobs/alerts
Unsubscribe: https://www.linkedin.com/comm/psettings/email-unsubscribe
`;

const INDEED = `Jobs are based on your search: react developer in Berlin

React Developer (m/w/d)
Beispiel Software GmbH - Berlin
Easily apply
Build web apps with React and TypeScript…

https://de.indeed.com/pagead/clk?mo=r&ad=xyz&jk=1a2b3c4d5e6f7a8b

Frontend Engineer
Muster AG - München
We are looking for an engineer to join…

https://de.indeed.com/rc/clk?jk=9f8e7d6c5b4a3a2b&from=ja

No: https://de.indeed.com/feedback?no=1
Yes: https://de.indeed.com/feedback?yes=1
`;

const INDEED_SINGLE = `Backend Engineer
Fabrik Digital GmbH
Köln

View job: https://cts.indeed.com/v3/abc?jk=0011223344556677

Maybe: https://de.indeed.com/feedback?maybe=1
`;

const STEPSTONE = `Hallo Sam,
wir haben einen neuen Job für dich gefunden, der hervorragend zu deinem Jobagenten passt und den du dir unbedingt ansehen solltest.

Passt hervorragend

Beliebter Job
Senior Softwareentwickler Java Backend für unsere Plattf…

Beispiel Versicherung AG
Köln, Düsseldorf
501-1000 Mitarbeiter
Feste Anstellung
Homeoffice möglich, Vollzeit
55.000 - 70.000 €/Jahr (geschätzt für Vollzeit)

Läuft bald ab

Ich bin interessiert
https://click.stepstone.de/aaa

Deine Aufgaben
Du entwickelst Services in Java.
Du arbeitest im Team.

Die vollständige Stellenbeschreibung findest du hier
https://click.stepstone.de/bbb

Diesen Job melden
https://click.stepstone.de/ccc

Fullstack Developer (m/w/d)
Muster Logistik GmbH
Berlin
50.000 - 60.000 €/Jahr
https://click.stepstone.de/ddd

Jobagent abmelden
https://click.stepstone.de/eee
`;

describe('senderBoard', () => {
  it('knows the alert senders, by address or domain', () => {
    expect(senderBoard('LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>')).toBe('linkedin');
    expect(senderBoard('StepStone Jobagent <info@jobagent.stepstone.de>')).toBe('stepstone');
    expect(senderBoard('donotreply@match.indeed.com')).toBe('indeed');
  });

  it('leaves other mail from the same boards alone', () => {
    expect(senderBoard('StepStone <info@email.stepstone.de>')).toBeNull();
    expect(senderBoard('Indeed Apply <indeedapply@indeed.com>')).toBeNull();
    expect(senderBoard('Someone <me@example.com>')).toBeNull();
  });
});

describe('parseAlertMail', () => {
  it('reads LinkedIn alerts and skips the footer links', () => {
    const jobs = parseAlertMail('linkedin', LINKEDIN);
    expect(jobs).toEqual([
      expect.objectContaining({
        title: 'Frontend Developer',
        company: 'Acme Labs',
        city: 'Berlin',
        ref: '4012345678',
        truncated: false,
      }),
      expect.objectContaining({
        title: 'Senior React Engineer',
        company: 'Nordwind GmbH',
        city: 'Hamburg',
        ref: '4012345679',
      }),
    ]);
  });

  it('reads Indeed\'s "Company - City" lines and its job keys', () => {
    const jobs = parseAlertMail('indeed', INDEED);
    expect(jobs.map((job) => [job.title, job.company, job.city, job.ref])).toEqual([
      ['React Developer (m/w/d)', 'Beispiel Software GmbH', 'Berlin', '1a2b3c4d5e6f7a8b'],
      ['Frontend Engineer', 'Muster AG', 'München', '9f8e7d6c5b4a3a2b'],
    ]);
  });

  it('reads a single-job Indeed alert', () => {
    expect(parseAlertMail('indeed', INDEED_SINGLE)).toEqual([
      expect.objectContaining({ title: 'Backend Engineer', company: 'Fabrik Digital GmbH' }),
    ]);
  });

  it("skips Indeed's labelled detail lines (job type, schedule, work setting)", () => {
    const mail = `Barkeeper (m/w/d)
Elbtal Hotels GmbH
Hamburg
Job type: Berufsausbildung, Duales Studium
Schedule: Wochenendarbeit möglich, Schichtdienst
Work setting: Bar

View job: https://cts.indeed.com/v3/abc?jk=0011223344556688
`;
    expect(parseAlertMail('indeed', mail)).toEqual([
      expect.objectContaining({
        title: 'Barkeeper (m/w/d)',
        company: 'Elbtal Hotels GmbH',
        city: 'Hamburg',
      }),
    ]);
  });

  it('reads StepStone alerts with cut titles, and skips the ad text and footer links', () => {
    const jobs = parseAlertMail('stepstone', STEPSTONE);
    expect(jobs).toEqual([
      expect.objectContaining({
        title: 'Senior Softwareentwickler Java Backend für unsere Plattf',
        company: 'Beispiel Versicherung AG',
        city: 'Köln',
        location: 'Köln, Düsseldorf',
        url: 'https://click.stepstone.de/aaa',
        truncated: true,
      }),
      expect.objectContaining({
        title: 'Fullstack Developer (m/w/d)',
        company: 'Muster Logistik GmbH',
        city: 'Berlin',
      }),
    ]);
    // No board id in StepStone links: a hash of the job keeps it stable from email to email.
    expect(jobs[0]?.ref).toMatch(/^[\da-f]{16}$/);
    expect(parseAlertMail('stepstone', STEPSTONE)[0]?.ref).toBe(jobs[0]?.ref);
  });

  it('gives nothing for mail without job cards', () => {
    expect(parseAlertMail('linkedin', 'Hello,\nThanks for applying.\n')).toEqual([]);
    expect(parseAlertMail('linkedin', '')).toEqual([]);
  });
});

describe('mail text', () => {
  it('turns HTML-only alerts into lines the reader understands', () => {
    const html =
      '<style>p{color:red}</style><table><tr><td><p>Frontend Developer</p><p>Acme Labs</p>' +
      '<p>Berlin</p><a class="btn" href="https://www.linkedin.com/comm/jobs/view/1/">View job</a></td></tr></table>' +
      '<p>Fish &amp; Chips</p>';
    const text = htmlToText(html);
    expect(text).not.toContain('color:red');
    expect(text).toContain('Fish & Chips');
    expect(parseAlertMail('linkedin', text)).toEqual([
      expect.objectContaining({ title: 'Frontend Developer', company: 'Acme Labs', ref: '1' }),
    ]);
  });

  it('prefers the plain text part and finds it inside multipart mail', () => {
    const encode = (text: string) => Buffer.from(text).toString('base64url');
    const payload = {
      mimeType: 'multipart/alternative',
      parts: [
        { mimeType: 'text/html', body: { data: encode('<p>html</p>') } },
        { mimeType: 'text/plain', body: { data: encode('plain') } },
      ],
    };
    expect(mailText(payload)).toBe('plain');
    expect(mailText({ mimeType: 'text/html', body: { data: encode('<p>only html</p>') } })).toBe(
      'only html',
    );
    expect(mailText(undefined)).toBe('');
  });
});
