import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { JobHunterSearchResponse } from '../../src/jobhunter/jobhunter.types';

/**
 * A real JobHunter response (3 jobs, descriptions shortened) used across tests. With `recent`,
 * the posted dates move up to the last hours (same order and gaps), so a search's "Posted"
 * days keep them: imports leave out jobs older than that.
 */
export function loadSearchResponse({ recent = true } = {}): JobHunterSearchResponse {
  const file = join(__dirname, 'jobhunter-search-response.json');
  const response = JSON.parse(readFileSync(file, 'utf8')) as JobHunterSearchResponse;
  if (!recent) return response;
  const times = response.data.map((job) => new Date(job.date_posted).getTime());
  const shift = Date.now() - 60 * 60 * 1000 - Math.max(...times);
  for (const job of response.data) {
    job.date_posted = new Date(new Date(job.date_posted).getTime() + shift).toISOString();
  }
  return response;
}
