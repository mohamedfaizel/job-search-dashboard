import { describe, expect, it } from 'vitest';
import {
  fromBase32,
  hashCode,
  maskEmail,
  newBackupCodes,
  newCode,
  newTotpSecret,
  otpauthUrl,
  sameHash,
  toBase32,
  totpAt,
  totpOk,
} from './codes';

describe('login codes', () => {
  it('makes 6-digit codes and hashes them without spaces or dashes', () => {
    expect(newCode()).toMatch(/^\d{6}$/);
    expect(hashCode('123 456')).toBe(hashCode('123456'));
    expect(hashCode('K7M2-Q9XD')).toBe(hashCode('k7m2q9xd'));
    expect(sameHash(hashCode('1'), hashCode('1'))).toBe(true);
    expect(sameHash(hashCode('1'), hashCode('2'))).toBe(false);
    expect(sameHash('a', 'ab')).toBe(false);
  });

  it('masks an email', () => {
    expect(maskEmail('mohamed@gmail.com')).toBe('mo…@gmail.com');
    expect(maskEmail('x')).toBe('x…@');
  });

  it('reads and writes base32', () => {
    const bytes = Buffer.from('12345678901234567890');
    expect(toBase32(bytes)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(fromBase32('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')).toEqual(bytes);
    expect(() => fromBase32('1!')).toThrow('Not base32');
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it('matches the RFC 6238 test codes, with 30 s of drift either way', () => {
    const secret = toBase32(Buffer.from('12345678901234567890'));
    // RFC 6238 SHA-1 at 59 s gives 94287082: the last 6 digits.
    expect(totpAt(secret, 1)).toBe('287082');
    expect(totpOk(secret, '287082', 59_000)).toBe(true);
    expect(totpOk(secret, '287 082', 89_000)).toBe(true);
    expect(totpOk(secret, '287082', 200_000)).toBe(false);
  });

  it('builds the authenticator link and backup codes', () => {
    const url = otpauthUrl('ABC', 'ada@example.com');
    expect(url).toContain('otpauth://totp/Job%20Search%20Hunter%3Aada%40example.com?secret=ABC');
    const codes = newBackupCodes();
    expect(codes).toHaveLength(10);
    expect(codes[0]).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
  });
});
