/**
 * Every outside site a guide links to, in one list for the web and the phone, so a moved page is
 * fixed in one spot. Key sign-up pages are in KEY_SIGNUP (guides.ts).
 */
export const LINKS = {
  googleAccess: 'https://myaccount.google.com/permissions',
  arbeitsagentur: 'https://www.arbeitsagentur.de/jobsuche/',
  linkedinJobs: 'https://www.linkedin.com/jobs/',
  indeed: 'https://de.indeed.com',
  stepstone: 'https://www.stepstone.de',
  claudeInChrome: 'https://claude.com/claude-in-chrome',
  chromeStore: 'https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn',
} as const;

export type LinkId = keyof typeof LINKS;
