/**
 * The "+ Job Hunter" bookmark: a tiny script you keep on your bookmark bar. On a job page it
 * opens our /add-from-page with what the page shows (its job info and text) after the "#". The
 * part after "#" never goes to any server, so only our page in your own browser reads it.
 */

/** Page text sent at most: an ad fits, a long page is cut. */
export const MAX_TEXT = 30_000;
/** Job info blocks sent at most, and the size of each. */
export const MAX_BLOCKS = 10;
export const MAX_BLOCK = 40_000;

/**
 * Where job sites show the company and the place (LinkedIn, Indeed, StepStone, XING and pages
 * marked up for search engines). The free reading uses them when a page has no job info built in.
 */
export const COMPANY_SPOTS = [
  '[data-testid="inlineHeader-companyName"]',
  '[data-company-name]',
  '[data-at="header-company-name"]',
  '.job-details-jobs-unified-top-card__company-name',
  '.topcard__org-name-link',
  '[itemprop="hiringOrganization"]',
  '[class*="companyName" i]',
];
export const PLACE_SPOTS = [
  '[data-testid="inlineHeader-companyLocation"]',
  '[data-testid="job-location"]',
  '[data-at="metadata-location"]',
  '.topcard__flavor--bullet',
  '[itemprop="addressLocality"]',
];

/** The bookmark's code for this app's address, e.g. "https://jobs.example.com". */
export function bookmarkletFor(origin: string): string {
  const spot = `function(l){for(var i=0;i<l.length;i++){try{var e=d.querySelector(l[i]);if(e&&e.innerText&&e.innerText.trim())return e.innerText.trim().slice(0,300)}catch(x){}}return ''}`;
  const code = `(function(){var d=document,q=${spot},j=[].slice.call(d.querySelectorAll('script[type="application/ld+json"]'),0,${MAX_BLOCKS}).map(function(s){return (s.textContent||'').slice(0,${MAX_BLOCK})});var p={u:location.href,t:d.title,x:(d.body?d.body.innerText:'').slice(0,${MAX_TEXT}),j:j,h:q(['h1']),c:q(${JSON.stringify(COMPANY_SPOTS)}),l:q(${JSON.stringify(PLACE_SPOTS)})};window.open(${JSON.stringify(`${origin}/add-from-page#`)}+encodeURIComponent(JSON.stringify(p)),'_blank')})()`;
  // A bookmarklet is a javascript: link by design: fixed code, it only opens this app.
  return `javascript:${code}`; // NOSONAR
}

/** What the bookmark sent, read back from the "#" part. Null when it is missing or broken. */
export interface SentPage {
  url: string;
  title: string;
  text: string;
  jsonLd: string[];
  /** Heading, company and place as the site shows them; only sent by the newer button. */
  heading?: string;
  company?: string;
  place?: string;
}

export function readSentPage(hash: string): SentPage | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  try {
    const p = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
    const url = str(p['u'], 2000);
    if (!/^https?:\/\//i.test(url)) return null;
    const blocks = Array.isArray(p['j']) ? p['j'] : [];
    const page: SentPage = {
      url,
      title: str(p['t'], 500),
      text: str(p['x'], MAX_TEXT),
      jsonLd: blocks
        .filter((b): b is string => typeof b === 'string')
        .slice(0, MAX_BLOCKS)
        .map((b) => b.slice(0, MAX_BLOCK)),
    };
    // Older buttons don't send these; empty ones are left out.
    const heading = str(p['h'], 300);
    const company = str(p['c'], 300);
    const place = str(p['l'], 300);
    if (heading) page.heading = heading;
    if (company) page.company = company;
    if (place) page.place = place;
    return page;
  } catch {
    return null;
  }
}

const GET_IT_NOW = 'jobsearch.getItNow';
/** A "Get it now" press counts for the page you send within this long. */
const GET_IT_NOW_MS = 30 * 60 * 1000;

/** Remembers which email job's page you just opened with "Get it now". */
export function rememberGetItNow(jobId: string, now = Date.now()): void {
  try {
    localStorage.setItem(GET_IT_NOW, JSON.stringify({ jobId, at: now }));
  } catch {
    // Private mode: the button then matches the job by its title and company instead.
  }
}

/** The job of a recent "Get it now" press, or null. */
export function recentGetItNow(now = Date.now()): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(GET_IT_NOW) ?? 'null') as {
      jobId?: unknown;
      at?: unknown;
    } | null;
    if (!saved || typeof saved.jobId !== 'string' || typeof saved.at !== 'number') return null;
    return now - saved.at < GET_IT_NOW_MS ? saved.jobId : null;
  } catch {
    return null;
  }
}

export function forgetGetItNow(): void {
  try {
    localStorage.removeItem(GET_IT_NOW);
  } catch {
    // Nothing to forget.
  }
}
