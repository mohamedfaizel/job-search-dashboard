import { describe, expect, it } from 'vitest';
import { promptParts } from './prompt-parts';

describe('promptParts', () => {
  it('keeps a prompt that fits as one part, word for word', () => {
    expect(promptParts('Short prompt', 100)).toEqual(['Short prompt']);
  });

  it('splits a long prompt at paragraph breaks into parts that each fit', () => {
    const paragraphs = Array.from({ length: 30 }, (_, i) => `Paragraph ${String(i)} `.repeat(20));
    const prompt = paragraphs.join('\n\n');
    const parts = promptParts(prompt, 2000);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(2000);
    expect(parts[0]).toMatch(/^Part 1 of \d+ of my request\. Do not start yet/);
    expect(parts.at(-1)).toMatch(/the last part of my request\. Now do everything/);
    // Nothing is lost: every paragraph is in one of the parts.
    for (const paragraph of paragraphs) {
      expect(parts.some((part) => part.includes(paragraph.trim()))).toBe(true);
    }
  });

  it('cuts one very long line where it must', () => {
    const parts = promptParts('x'.repeat(5000), 1500);
    expect(parts.length).toBe(5);
    expect(parts.join('').replace(/Part \d of \d[^\n]*\n\n/g, '')).toBe('x'.repeat(5000));
  });
});
