import { describe, expect, it } from 'vitest';
import { cleanAiBody, draftPrompt, draftSubject, templateDraft } from './draft-text';

const facts = {
  title: 'Frontend Developer',
  company: 'Acme',
  language: 'en',
  appliedAt: new Date('2026-11-02T10:00:00Z'),
  name: 'Sam Lee',
};

describe('follow-up draft text', () => {
  it('writes an English draft with the date and your name', () => {
    const draft = templateDraft(facts);
    expect(draft.subject).toBe('Following up on my application: Frontend Developer');
    expect(draft.body).toContain('Frontend Developer position at Acme on 2 November 2026');
    expect(draft.body.endsWith('Kind regards\nSam Lee')).toBe(true);
  });

  it('writes German for a German ad and leaves out an empty name', () => {
    const draft = templateDraft({ ...facts, language: 'de', name: '  ' });
    expect(draft.subject).toBe('Nachfrage zu meiner Bewerbung als Frontend Developer');
    expect(draft.body).toContain('am 2. November 2026');
    expect(draft.body.endsWith('Mit freundlichen Grüßen')).toBe(true);
  });

  it('asks the AI for facts only, in the ad language', () => {
    expect(draftPrompt(facts)).toContain('Write in English.');
    expect(draftPrompt(facts)).toContain('- My name: Sam Lee');
    const german = draftPrompt({ ...facts, language: 'de', name: '' });
    expect(german).toContain('"Sie" form');
    expect(german).toContain('(leave the signature without a name)');
    expect(draftSubject({ ...facts, language: null })).toContain('Following up');
  });

  it('keeps a good AI answer and drops a subject line', () => {
    const body =
      'Dear Hiring Team,\nI am still very interested in the role and would love an update.';
    expect(cleanAiBody(`Subject: Hi\n\n${body}`)).toBe(body);
    expect(cleanAiBody(body.repeat(40))?.length).toBe(2000);
  });

  it('refuses short answers and placeholders', () => {
    expect(cleanAiBody('Too short')).toBeNull();
    expect(
      cleanAiBody('Dear [Name], I am still very interested in the role, thank you.'),
    ).toBeNull();
  });
});
