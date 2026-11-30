import type { ChromeJob } from '@jobsearch/data';

/**
 * The prompt for the Claude in Chrome extension: open each link, read the ad, answer in JSON
 * lines. Always English (it's for Claude); the ad text comes back in its own language.
 */
export function chromePrompt(jobs: ChromeJob[]): string {
  return [
    'Open each job link below, one at a time, and read the job ad.',
    'Don\'t apply, sign in, click "Apply" or fill in any form.',
    'If a page asks you to log in or shows a captcha, skip it and set "status": "blocked".',
    'If the page says the job is no longer available, set "status": "closed".',
    'For each link, reply with one JSON object per line:',
    '{"ref":"…","url":"…","title":"…","company":"…","city":"…","remote":"yes|hybrid|no","salary":"…","type":"full-time|part-time|contract|internship","language":"en|de","germanLevel":"none|A2|B1|B2|C1|native","postedAt":"YYYY-MM-DD","status":"open|closed|blocked","description":"the full ad text"}',
    '',
    'Links:',
    ...jobs.map((job) => `${job.ref}  ${job.url}`),
    '',
    'Reply with the JSON lines only, between ===START=== and ===END===.',
  ].join('\n');
}
