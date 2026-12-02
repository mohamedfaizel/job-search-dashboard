import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { checkLink, fetchPage, isPrivateAddress, PageError } from './safe-fetch';

const problem = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof PageError ? error.problem : 'other';
  }
  return null;
};

describe('isPrivateAddress', () => {
  it('knows private, local and special ranges', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '::1',
      'fd00::1',
      '::ffff:10.0.0.1',
      '0.0.0.0',
    ]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    for (const ip of ['8.8.8.8', '172.32.0.1', '2a00:1450::1'])
      expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('checkLink', () => {
  it('accepts public http(s) links', () => {
    expect(checkLink(' https://careers.example.com/job/1 ').hostname).toBe('careers.example.com');
  });

  it('refuses other schemes, ports, logins, local hosts and blocked boards', () => {
    expect(problem(() => checkLink('ftp://x.example'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('file:///etc/passwd'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('https://x.example:8080/'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('https://a:b@x.example/'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('http://localhost/'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('http://169.254.169.254/latest'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('http://[::1]/'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('not a link'))).toBe('BAD_LINK');
    expect(problem(() => checkLink('https://www.linkedin.com/jobs/view/1'))).toBe('BLOCKED_SITE');
  });
});

describe('fetchPage', () => {
  const pool = () => {
    const mock = new MockAgent();
    mock.disableNetConnect();
    return mock;
  };

  it('reads an HTML page, following a checked redirect', async () => {
    const mock = pool();
    const site = mock.get('https://jobs.example.com');
    site.intercept({ path: '/old' }).reply(301, '', { headers: { location: '/job/1' } });
    site
      .intercept({ path: '/job/1' })
      .reply(200, '<html>job</html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    await expect(fetchPage('https://jobs.example.com/old', mock)).resolves.toEqual({
      html: '<html>job</html>',
      url: 'https://jobs.example.com/job/1',
    });
  });

  it('reads robots.txt as text when asked, and tells the status of an error', async () => {
    const mock = pool();
    const site = mock.get('https://acme.example');
    site
      .intercept({ path: '/robots.txt' })
      .reply(200, 'User-agent: *', { headers: { 'content-type': 'text/plain' } });
    site.intercept({ path: '/gone' }).reply(404, 'nope');
    await expect(
      fetchPage('https://acme.example/robots.txt', mock, { text: true }),
    ).resolves.toMatchObject({ html: 'User-agent: *' });
    await expect(fetchPage('https://acme.example/gone', mock)).rejects.toMatchObject({
      problem: 'PAGE_UNREACHABLE',
      status: 404,
    });
  });

  it.each(['text/plain', 'text/html', 'application/octet-stream', ''])(
    'reads robots.txt sent as "%s" (M4)',
    async (type) => {
      const mock = pool();
      mock
        .get('https://acme.example')
        .intercept({ path: '/robots.txt' })
        .reply(200, 'User-agent: *\nDisallow: /x', {
          headers: type ? { 'content-type': type } : {},
        });
      await expect(
        fetchPage('https://acme.example/robots.txt', mock, { text: true }),
      ).resolves.toMatchObject({ html: 'User-agent: *\nDisallow: /x' });
    },
  );

  it('asks before following a redirect and reads nothing when told no (M3)', async () => {
    const mock = pool();
    mock
      .get('https://acme.example')
      .intercept({ path: '/jobs' })
      .reply(302, '', { headers: { location: 'https://careers.other.example/acme' } });
    // No interceptor for the other site: reaching it would fail the test with another error.
    const seen: string[] = [];
    const stop = new Error('robots says no');
    await expect(
      fetchPage('https://acme.example/jobs', mock, {
        beforeRedirect: (next) => {
          seen.push(next.toString());
          return Promise.reject(stop);
        },
      }),
    ).rejects.toBe(stop);
    expect(seen).toEqual(['https://careers.other.example/acme']);
  });

  it('stops at redirects to blocked boards, errors and files that are not pages', async () => {
    const mock = pool();
    const site = mock.get('https://jobs.example.com');
    site
      .intercept({ path: '/to-linkedin' })
      .reply(302, '', { headers: { location: 'https://www.linkedin.com/jobs/view/1' } });
    site.intercept({ path: '/gone' }).reply(404, 'no');
    site
      .intercept({ path: '/file.pdf' })
      .reply(200, '%PDF', { headers: { 'content-type': 'application/pdf' } });
    site.intercept({ path: '/no-location' }).reply(302, '');
    const problem = async (path: string) => {
      try {
        await fetchPage(`https://jobs.example.com${path}`, mock);
      } catch (error) {
        return error instanceof PageError ? error.problem : 'other';
      }
      return null;
    };
    expect(await problem('/to-linkedin')).toBe('BLOCKED_SITE');
    expect(await problem('/gone')).toBe('PAGE_UNREACHABLE');
    expect(await problem('/file.pdf')).toBe('NOT_A_PAGE');
    expect(await problem('/no-location')).toBe('PAGE_UNREACHABLE');
    expect(await problem('/not-set-up')).toBe('PAGE_UNREACHABLE');
  });

  it('never connects to a name that points inside the machine', async () => {
    // "localtest.me" style names resolve to 127.0.0.1; "localhost." with a dot skips our name check.
    await expect(fetchPage('http://localhost./')).rejects.toMatchObject({
      problem: 'PAGE_UNREACHABLE',
    });
  });
});
