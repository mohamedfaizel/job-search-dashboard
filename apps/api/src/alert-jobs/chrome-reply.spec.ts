import { describe, expect, it } from 'vitest';
import { chromeRef, parseChromeReply } from './chrome-reply';

describe('Claude in Chrome reply', () => {
  it('gives every job the same short code', () => {
    expect(chromeRef('job-1')).toMatch(/^js-[\da-f]{6}$/);
    expect(chromeRef('job-1')).toBe(chromeRef('job-1'));
    expect(chromeRef('job-1')).not.toBe(chromeRef('job-2'));
  });

  it('reads the JSON lines between the markers and cleans each field', () => {
    const reply = [
      'Here you go:',
      '===START===',
      '{"ref":"js-aaaaaa","title":"Backend Developer","city":"Berlin","remote":"Hybrid","language":"de","germanLevel":"native","postedAt":"2026-11-20","status":"open","description":"Full ad text"}',
      '{"ref":"js-bbbbbb","status":"closed"},',
      'not json {',
      '{"ref":"js-cccccc","status":"weird","germanLevel":"fluent","postedAt":"2999-01-01","remote":"maybe"}',
      '{"title":"no ref"}',
      '{broken',
      '===END===',
      '{"ref":"js-after","status":"open"}',
    ].join('\n');
    const { lines, bad } = parseChromeReply(reply);
    expect(bad).toBe(2);
    expect(lines.map((line) => line.ref)).toEqual(['js-aaaaaa', 'js-bbbbbb', 'js-cccccc']);
    expect(lines[0]).toMatchObject({
      title: 'Backend Developer',
      remote: 'hybrid',
      language: 'de',
      germanLevel: 'C2',
      status: 'open',
      description: 'Full ad text',
    });
    expect(lines[0]?.postedAt?.toISOString()).toBe('2026-11-20T00:00:00.000Z');
    expect(lines[1]).toMatchObject({ status: 'closed', description: null });
    // Unknown values are left out, never guessed.
    expect(lines[2]).toMatchObject({
      status: 'open',
      germanLevel: null,
      postedAt: null,
      remote: null,
    });
  });

  it('reads a reply without markers too', () => {
    expect(parseChromeReply('{"ref":"js-1","status":"blocked"}').lines).toEqual([
      expect.objectContaining({ ref: 'js-1', status: 'blocked' }),
    ]);
    expect(parseChromeReply('')).toEqual({ lines: [], bad: 0 });
  });
});
