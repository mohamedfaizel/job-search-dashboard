import { describe, expect, it } from 'vitest';
import {
  APP_PLACES,
  GUIDE_GROUPS,
  GUIDE_IDS,
  GUIDES,
  guideForError,
  guideOf,
  guidesFor,
  KEY_GUIDE,
  KEY_SIGNUP,
} from './guides';
import { LINKS } from './links';
import { GUIDE_TEXT } from './text';

/** Every {name} a text asks to be filled in. */
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

describe('guides', () => {
  it('sends an error to the place that fixes it, and nowhere for others', () => {
    expect(guideForError('AI_KEY_MISSING')).toBe('aiKey');
    expect(guideForError('HUNTER_KEY_MISSING')).toBe('hunterKey');
    expect(guideForError('GMAIL_SEND_NOT_ALLOWED')).toBe('gmailSend');
    expect(guideForError('SOMETHING_ELSE')).toBeNull();
    expect(guideForError(null)).toBeNull();
  });

  it('has a sign-up link for every key a guide names', () => {
    for (const guide of Object.values(GUIDES)) {
      if ('key' in guide) expect(KEY_SIGNUP[guide.key]).toMatch(/^https:\/\//);
    }
  });

  it('has a guide for every kind of key, about that key', () => {
    for (const [kind, id] of Object.entries(KEY_GUIDE)) {
      const guide = guideOf(id);
      expect(guide.place).toBe('keys');
      if (kind !== 'GEMINI') expect(guide.key).toBe(kind);
    }
  });

  it('only links to https sites', () => {
    for (const url of [...Object.values(LINKS), ...Object.values(KEY_SIGNUP)]) {
      expect(url).toMatch(/^https:\/\/[^\s]+$/);
    }
  });

  it('puts each guide in a known group and place', () => {
    for (const id of GUIDE_IDS) {
      const guide = guideOf(id);
      expect(GUIDE_GROUPS).toContain(guide.group);
      if (guide.place) expect(APP_PLACES).toContain(guide.place);
    }
  });

  it('shows admin guides to admins only, and web-only guides on the web only', () => {
    const user = guidesFor({ admin: false, web: true });
    expect(user).not.toContain('adminPeople');
    expect(user).toContain('claudeChrome');
    expect(guidesFor({ admin: true, web: true })).toContain('adminPeople');
    const phone = guidesFor({ admin: false, web: false });
    expect(phone).not.toContain('claudeChrome');
    expect(phone).not.toContain('jobHunterButton');
    expect(phone).toContain('aiKey');
  });
});

describe('guide words', () => {
  for (const locale of ['en', 'de'] as const) {
    const text = GUIDE_TEXT[locale];

    it(`has every guide in ${locale}, with a title, a text and at most 3 steps`, () => {
      expect(Object.keys(text.guides).sort()).toEqual([...GUIDE_IDS].sort());
      for (const words of Object.values(text.guides)) {
        expect(words.title.trim()).not.toBe('');
        expect(words.text.trim()).not.toBe('');
        expect(Object.keys(words).filter((k) => /^s\d$/.test(k)).length).toBeLessThanOrEqual(3);
      }
    });

    it(`names only known places in ${locale}`, () => {
      for (const words of Object.values(text.guides)) {
        for (const line of Object.values(words) as string[]) {
          for (const name of placeholders(line)) expect(APP_PLACES).toContain(name);
        }
      }
    });

    it(`has a name for every group, link and key in ${locale}`, () => {
      expect(Object.keys(text.group).sort()).toEqual([...GUIDE_GROUPS].sort());
      expect(Object.keys(text.link).sort()).toEqual(Object.keys(LINKS).sort());
      expect(Object.keys(text.get).sort()).toEqual(Object.keys(KEY_SIGNUP).sort());
    });
  }
});
