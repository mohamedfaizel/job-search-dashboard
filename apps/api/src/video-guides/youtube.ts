import { fetchPage } from '../job-page/safe-fetch';

const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const ID = /^[\w-]{11}$/;

/**
 * Finds the 11-character video id in a YouTube link: youtube.com/watch?v=…, youtu.be/…,
 * youtube.com/shorts/… or /embed/…. Returns null for anything else, so only YouTube plays.
 */
export function youtubeId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname.toLowerCase() === 'youtu.be') id = parts[0];
  else if (parts[0] === 'watch') id = url.searchParams.get('v');
  else if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') id = parts[1];
  return id && ID.test(id) ? id : null;
}

/**
 * Asks YouTube for a video's title (its public oEmbed answer), through the safe page reader.
 * Returns null when YouTube does not answer or the video is private, so the admin types one.
 */
export async function youtubeTitle(
  id: string,
  read: typeof fetchPage = fetchPage,
): Promise<string | null> {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  try {
    const { html } = await read(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
      undefined,
      { text: true },
    );
    const data = JSON.parse(html) as { title?: unknown };
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
  } catch {
    return null;
  }
}
