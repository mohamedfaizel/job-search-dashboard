import {
  bookmarkletFor,
  forgetGetItNow,
  readSentPage,
  recentGetItNow,
  rememberGetItNow,
} from './jobHunterButton';

describe('the "+ Job Hunter" bookmark', () => {
  it('opens our page with what the job page shows', () => {
    const code = bookmarkletFor('https://jobs.example.com');
    expect(code.startsWith('javascript:(function(){')).toBe(true);
    expect(code).toContain('"https://jobs.example.com/add-from-page#"');
    expect(code).toContain('application/ld+json');
  });

  it('reads back what it sent, and nothing broken', () => {
    const hash = `#${encodeURIComponent(
      JSON.stringify({ u: 'https://x.example/1', t: 'Job', x: 'Text', j: ['{}', 5] }),
    )}`;
    expect(readSentPage(hash)).toEqual({
      url: 'https://x.example/1',
      title: 'Job',
      text: 'Text',
      jsonLd: ['{}'],
    });
    expect(readSentPage('')).toBeNull();
    expect(readSentPage('#%7Bbroken')).toBeNull();
    expect(readSentPage(`#${encodeURIComponent('{"u":"javascript:alert(1)"}')}`)).toBeNull();
  });

  it('remembers a "Get it now" press for half an hour', () => {
    rememberGetItNow('job-1', 1000);
    expect(recentGetItNow(1000 + 29 * 60 * 1000)).toBe('job-1');
    expect(recentGetItNow(1000 + 31 * 60 * 1000)).toBeNull();
    forgetGetItNow();
    expect(recentGetItNow(1000)).toBeNull();
  });
});
