import { createHash } from 'node:crypto';

/** Jobs listed under "N jobs need one click" on Job posts. */
export const CHROME_BATCH = 10;
/** "js-8f2a": a short stable code for a job (kept for older bell notes and links). */
export const chromeRef = (jobId: string) =>
  `js-${createHash('sha1').update(jobId).digest('hex').slice(0, 6)}`;
