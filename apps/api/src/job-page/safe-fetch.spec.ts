import { describe, expect, it } from 'vitest';
import { checkLink, isPrivateAddress, PageError } from './safe-fetch';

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
