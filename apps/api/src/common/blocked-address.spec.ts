import { describe, expect, it } from 'vitest';
import { checkLink, PageError } from '../job-page/safe-fetch';
import { embeddedIpv4, ipv6Groups, isBlockedAddress } from './blocked-address';

describe('ipv6Groups', () => {
  it('turns every spelling of one address into the same 8 numbers', () => {
    const loopback = [0, 0, 0, 0, 0, 0xffff, 0x7f00, 1];
    expect(ipv6Groups('::ffff:127.0.0.1')).toEqual(loopback);
    expect(ipv6Groups('::ffff:7f00:1')).toEqual(loopback);
    expect(ipv6Groups('0:0:0:0:0:FFFF:7F00:0001')).toEqual(loopback);
    expect(ipv6Groups('[::ffff:7f00:1]')).toEqual(loopback);
    expect(ipv6Groups('fe80::1%eth0')).toEqual([0xfe80, 0, 0, 0, 0, 0, 0, 1]);
    expect(ipv6Groups('127.0.0.1')).toBeNull();
    expect(ipv6Groups('not an ip')).toBeNull();
  });
});

describe('embeddedIpv4', () => {
  it('finds the IPv4 address hidden in each IPv6 form', () => {
    expect(embeddedIpv4('::ffff:127.0.0.1')).toBe('127.0.0.1'); // mapped, dotted
    expect(embeddedIpv4('::ffff:7f00:1')).toBe('127.0.0.1'); // mapped, as the URL parser writes it
    expect(embeddedIpv4('::ffff:0:a9fe:a9fe')).toBe('169.254.169.254'); // translated
    expect(embeddedIpv4('::7f00:1')).toBe('127.0.0.1'); // compatible
    expect(embeddedIpv4('64:ff9b::a00:1')).toBe('10.0.0.1'); // NAT64
    expect(embeddedIpv4('64:ff9b::10.0.0.1')).toBe('10.0.0.1');
    expect(embeddedIpv4('2002:7f00:1::')).toBe('127.0.0.1'); // 6to4
    expect(embeddedIpv4('2001:0:4136:e378:8000:63bf:80ff:fffe')).toBe('127.0.0.1'); // Teredo
    expect(embeddedIpv4('2606:4700::1111')).toBeNull();
  });
});

describe('isBlockedAddress', () => {
  it.each([
    // IPv4
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '127.255.255.254',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.8',
    '192.0.2.10',
    '192.88.99.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.7',
    '203.0.113.7',
    '224.0.0.1',
    '255.255.255.255',
    // IPv6 itself
    '::',
    '::1',
    '[::1]',
    '0:0:0:0:0:0:0:1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'fe80::1%eth0',
    'febf::1',
    'fec0::1',
    'ff02::1',
    '2001:db8::1',
    '3fff::1',
    '100::1',
    '64:ff9b:1::1',
    // IPv4 inside IPv6: the audit's examples and their other spellings
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '[::ffff:7f00:1]',
    '::FFFF:7F00:0001',
    '::ffff:10.0.0.1',
    '::ffff:a9fe:a9fe',
    '::ffff:0:7f00:1',
    '::127.0.0.1',
    '::7f00:1',
    '::8.8.8.8', // the old IPv4-compatible form is never a real website
    '64:ff9b::7f00:1',
    '64:ff9b::127.0.0.1',
    '64:ff9b::a9fe:a9fe',
    '2002:7f00:1::',
    '2002:808:808::1', // 6to4 is a tunnel, refused even with a public address inside
    '2001:0:4136:e378:8000:63bf:80ff:fffe',
    // Not an address at all
    'example.com',
    '',
  ])('blocks %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '172.32.0.1',
    '100.128.0.1',
    '2a00:1450:4001:82a::200e',
    '2606:4700::1111',
    '::ffff:8.8.8.8',
    '::ffff:808:808',
    '64:ff9b::808:808',
  ])('allows the public address %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });
});

describe('checkLink with IPv6 literals', () => {
  const problem = (link: string) => {
    try {
      checkLink(link);
    } catch (error) {
      return error instanceof PageError ? error.problem : 'other';
    }
    return null;
  };

  it.each([
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/',
    'http://[0:0:0:0:0:ffff:7f00:1]/',
    'http://[::ffff:169.254.169.254]/latest/meta-data',
    'http://[64:ff9b::127.0.0.1]/',
    'http://[2002:7f00:1::]/',
    'http://[::127.0.0.1]/',
    'http://[fe80::1]/',
    'http://[::]/',
    'http://0x7f.0.0.1/',
    'http://2130706433/',
    'http://127.1/',
  ])('refuses %s', (link) => {
    expect(problem(link)).toBe('BAD_LINK');
  });

  it('still accepts a public IPv6 literal', () => {
    expect(problem('https://[2606:4700::1111]/')).toBeNull();
  });
});
