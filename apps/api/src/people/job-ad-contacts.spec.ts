import { describe, expect, it } from 'vitest';
import { contactsFromAd } from './job-ad-contacts';
import { quoteFound } from './quote';

describe('contactsFromAd', () => {
  it('reads a German contact with title on the next line and their own email', () => {
    const ad = [
      'Wir freuen uns auf deine Bewerbung!',
      'Deine Ansprechpartnerin:',
      'Frau Anna Schmidt',
      'Senior Recruiterin',
      'anna.schmidt@acme.de · jobs@acme.de',
    ].join('\n');
    const [c] = contactsFromAd(ad, 'Acme GmbH');
    expect(c).toMatchObject({
      name: 'Anna Schmidt',
      nameKey: 'anna schmidt',
      title: 'Senior Recruiterin',
      email: 'anna.schmidt@acme.de',
    });
    expect(quoteFound(c!.quote, ad)).toBe(true);
    expect(c!.quote.startsWith('Deine Ansprechpartnerin:')).toBe(true);
  });

  it('reads an English contact with the title on the same line', () => {
    const ad = 'Questions? Reach out to John Doe, Head of Engineering, any time.';
    expect(contactsFromAd(ad)).toEqual([
      expect.objectContaining({ name: 'John Doe', title: 'Head of Engineering', email: null }),
    ]);
  });

  it('keeps Dr. and particles, and folds umlauts in the key', () => {
    const ad = 'Ihr Ansprechpartner ist Herr Dr. Jürgen von Müller (Teamleiter Entwicklung).';
    const [c] = contactsFromAd(ad);
    expect(c).toMatchObject({ name: 'Dr. Jürgen von Müller', title: 'Teamleiter Entwicklung' });
    expect(c?.nameKey).toBe('juergen von mueller');
  });

  it('never takes a generic inbox as the person’s email', () => {
    const ad = 'Kontakt: Lena Weber\nBewerbungen bitte an karriere@acme.de';
    expect(contactsFromAd(ad)[0]).toMatchObject({ name: 'Lena Weber', email: null });
  });

  it('finds nobody when no contact line names a person', () => {
    expect(contactsFromAd('Contact us at jobs@acme.de. Human Resources Team')).toEqual([]);
    expect(contactsFromAd('Wir bieten Home Office und Kaffee. Max Mustermann')).toEqual([]);
    expect(contactsFromAd(null)).toEqual([]);
  });

  it('does not read the company name as a person', () => {
    expect(contactsFromAd('Kontakt: Blue Yonder GmbH, Karlsruhe', 'Blue Yonder')).toEqual([]);
  });

  it('reads HTML ads and lists each person once', () => {
    const ad =
      '<p>Your contact: <b>Maria Rossi</b> – Talent Acquisition Partner</p><p>Contact Maria Rossi</p>';
    const found = contactsFromAd(ad);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: 'Maria Rossi', title: 'Talent Acquisition Partner' });
  });

  it('ignores a line under the name that is not a role', () => {
    const ad = 'Ansprechpartner: Tim Becker\nTel. +49 40 1234567';
    expect(contactsFromAd(ad)[0]).toMatchObject({ name: 'Tim Becker', title: null });
  });
});
