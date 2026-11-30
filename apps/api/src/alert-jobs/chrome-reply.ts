import { createHash } from 'node:crypto';

/** Jobs in one Claude in Chrome prompt: one run stays short. */
export const CHROME_BATCH = 10;
/** The longest reply we read, and the longest ad text we keep from it. */
export const MAX_REPLY = 300_000;
const MAX_DESCRIPTION = 20_000;

/** "js-8f2a": the code that ties a reply line to a job. The same job always gets the same one. */
export const chromeRef = (jobId: string) =>
  `js-${createHash('sha1').update(jobId).digest('hex').slice(0, 6)}`;

/** One line of Claude in Chrome's reply, checked and cleaned. Fields it didn't give are null. */
export interface ChromeLine {
  ref: string;
  status: 'open' | 'closed' | 'blocked';
  title: string | null;
  city: string | null;
  remote: 'yes' | 'hybrid' | 'no' | null;
  language: string | null;
  /** A CEFR level ("B2"), "C2" for native, or null for none / not said. */
  germanLevel: string | null;
  postedAt: Date | null;
  description: string | null;
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return clean === '' || clean === '…' ? null : clean.slice(0, max);
};

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | null => {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return allowed.find((item) => item === lower) ?? null;
};

function level(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (raw === 'NATIVE') return 'C2';
  return /^[ABC][12]$/.test(raw) ? raw : null;
}

function date(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const parsed = new Date(value.slice(0, 10));
  return Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now() ? null : parsed;
}

/**
 * Reads the reply Claude in Chrome gave: the JSON lines between ===START=== and ===END=== (or
 * the whole text when the markers are missing). A line that isn't a JSON object with a ref is
 * counted in `bad` and skipped, never guessed.
 */
export function parseChromeReply(reply: string): { lines: ChromeLine[]; bad: number } {
  const body = reply.slice(0, MAX_REPLY);
  const start = body.indexOf('===START===');
  const end = body.indexOf('===END===', start + 1);
  const inside = start >= 0 ? body.slice(start + 11, end > start ? end : undefined) : body;
  const lines: ChromeLine[] = [];
  let bad = 0;
  for (const raw of inside.split(/\r?\n/)) {
    const line = raw.trim().replace(/,$/, '');
    if (!line.startsWith('{')) continue;
    let value: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
      value = parsed as Record<string, unknown>;
    } catch {
      bad += 1;
      continue;
    }
    const ref = text(value['ref'], 20);
    if (!ref) {
      bad += 1;
      continue;
    }
    lines.push({
      ref,
      status: oneOf(value['status'], ['open', 'closed', 'blocked'] as const) ?? 'open',
      title: text(value['title'], 300),
      city: text(value['city'], 120),
      remote: oneOf(value['remote'], ['yes', 'hybrid', 'no'] as const),
      language: oneOf(value['language'], ['en', 'de'] as const),
      germanLevel: level(value['germanLevel']),
      postedAt: date(value['postedAt']),
      description: text(value['description'], MAX_DESCRIPTION),
    });
  }
  return { lines, bad };
}
