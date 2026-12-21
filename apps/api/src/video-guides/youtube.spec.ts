import { describe, expect, it, vi } from 'vitest';
import { youtubeId, youtubeTitle } from './youtube';

describe('youtubeId', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/watch?v=dQw4w9WgXcQ&t=30s', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['  https://youtu.be/dQw4w9WgXcQ?si=abc ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['http://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('reads %s', (link, id) => {
    expect(youtubeId(link)).toBe(id);
  });

  it.each([
    'not a link',
    'ftp://youtube.com/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/123456',
    'https://evil.example/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/watch',
    'https://www.youtube.com/channel/UC123',
    'https://youtu.be/',
  ])('refuses %s', (link) => {
    expect(youtubeId(link)).toBeNull();
  });
});

describe('youtubeTitle', () => {
  it('reads the title from YouTube’s oEmbed answer', async () => {
    const read = vi.fn().mockResolvedValue({ html: '{"title":"  Find jobs  "}', url: '' });
    await expect(youtubeTitle('dQw4w9WgXcQ', read)).resolves.toBe('Find jobs');
    expect(read.mock.calls[0]?.[0]).toBe(
      'https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ',
    );
    expect(read.mock.calls[0]?.[2]).toEqual({ text: true });
  });

  it('gives null when there is no title or YouTube does not answer', async () => {
    const empty = vi.fn().mockResolvedValue({ html: '{"title":" "}', url: '' });
    await expect(youtubeTitle('dQw4w9WgXcQ', empty)).resolves.toBeNull();
    const bad = vi.fn().mockResolvedValue({ html: 'oops', url: '' });
    await expect(youtubeTitle('dQw4w9WgXcQ', bad)).resolves.toBeNull();
    const down = vi.fn().mockRejectedValue(new Error('down'));
    await expect(youtubeTitle('dQw4w9WgXcQ', down)).resolves.toBeNull();
  });
});
