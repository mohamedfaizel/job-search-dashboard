import { describe, expect, it } from 'vitest';
import { robotsFromBody } from './site-reader.service';

const RULES = 'User-agent: *\nDisallow: /intern/\n';

describe('robotsFromBody', () => {
  it('reads the rules whatever content type the file came with', () => {
    // The body is the same for text/plain, text/html and application/octet-stream: the type
    // header is no longer looked at, only the text.
    expect(robotsFromBody(RULES)).toEqual({ allow: [], disallow: ['/intern/'] });
    expect(robotsFromBody(`\uFEFF${RULES}`)).toEqual({ allow: [], disallow: ['/intern/'] });
  });

  it('never treats an HTML page as an empty robots.txt that allows everything', () => {
    expect(robotsFromBody('<!DOCTYPE html><html><body>Not found</body></html>')).toBeNull();
    expect(robotsFromBody('  <html lang="de"><head></head></html>')).toBeNull();
    expect(robotsFromBody('<!-- error page --><p>Oops</p>')).toBeNull();
  });

  it('an empty file still means nothing is blocked', () => {
    expect(robotsFromBody('')).toEqual({ allow: [], disallow: [] });
  });
});
