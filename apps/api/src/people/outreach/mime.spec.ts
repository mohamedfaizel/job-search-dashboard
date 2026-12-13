import { describe, expect, it } from 'vitest';
import { buildMime, mailText, newMailId, textHash } from './mime';

const parts = {
  from: 'me@gmail.com',
  to: 'jana@acme.de',
  subject: 'Frontend role',
  body: 'Hello {{NAME}},\nshort question.',
  sourceLine: 'I found your details on acme.de/team.',
};

const bodyOf = (raw: string) =>
  Buffer.from(raw.split('\r\n\r\n')[1]!.replace(/\r\n/g, ''), 'base64').toString('utf8');

describe('mime', () => {
  it('builds a plain text UTF-8 mail with our Message-ID', () => {
    const raw = buildMime(parts, '<jsh.1@gmail.com>', new Date('2026-12-07T10:00:00Z'));
    expect(raw).toContain('From: me@gmail.com\r\nTo: jana@acme.de\r\nSubject: Frontend role\r\n');
    expect(raw).toContain('Message-ID: <jsh.1@gmail.com>\r\n');
    expect(raw).toContain('Date: Mon, 07 Dec 2026 10:00:00 +0000\r\n');
    expect(raw).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(bodyOf(raw)).toBe(
      'Hello {{NAME}},\r\nshort question.\r\n\r\nI found your details on acme.de/team.',
    );
  });

  it('encodes non-ASCII subjects and never lets a line break add a header', () => {
    const raw = buildMime(
      { ...parts, subject: 'Grüße\r\nBcc: evil@x.de', to: 'jana@acme.de\nBcc: evil@x.de' },
      '<m@x>',
    );
    const headers = raw.split('\r\n\r\n')[0]!;
    expect(headers).not.toMatch(/^Bcc:/m);
    expect(headers).toContain(
      `Subject: =?UTF-8?B?${Buffer.from('Grüße Bcc: evil@x.de').toString('base64')}?=`,
    );
  });

  it('wraps long bodies at 76 characters', () => {
    const raw = buildMime({ ...parts, body: 'x'.repeat(300), sourceLine: '' }, '<m@x>');
    const lines = raw.split('\r\n\r\n')[1]!.split('\r\n');
    expect(lines.every((line) => line.length <= 76)).toBe(true);
    expect(bodyOf(raw)).toBe('x'.repeat(300));
  });

  it('adds the source line after a blank line, or nothing when empty', () => {
    expect(mailText({ body: 'Hi', sourceLine: 'Source' })).toBe('Hi\n\nSource');
    expect(mailText({ body: 'Hi', sourceLine: ' ' })).toBe('Hi');
  });

  it('changes the hash when the address or any text changes', () => {
    const base = textHash(parts);
    expect(textHash({ ...parts, to: ' JANA@acme.de ' })).toBe(base);
    expect(textHash({ ...parts, to: 'other@acme.de' })).not.toBe(base);
    expect(textHash({ ...parts, body: 'changed' })).not.toBe(base);
    expect(textHash({ ...parts, sourceLine: '' })).not.toBe(base);
  });

  it('makes a fresh Message-ID on the sender domain', () => {
    const a = newMailId('me@gmail.com');
    expect(a).toMatch(/^<jsh\.[0-9a-f-]{36}@gmail\.com>$/);
    expect(newMailId('me@gmail.com')).not.toBe(a);
    expect(newMailId('broken')).toMatch(/@localhost>$/);
  });
});

describe('mime drafts', () => {
  it('leaves out the To header when there is no address yet', () => {
    const raw = buildMime({ ...parts, to: ' ' }, '<m@x>');
    expect(raw).not.toContain('To:');
    expect(raw).toContain('From: me@gmail.com\r\nSubject: Frontend role\r\n');
  });
});
