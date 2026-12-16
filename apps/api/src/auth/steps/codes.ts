import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** How long an emailed code works, and how many wrong tries it allows. */
export const CODE_MINUTES = 15;
export const CODE_TRIES = 5;
/** A new code can be sent this many seconds after the last one ("Send again in 0:45"). */
export const RESEND_SECONDS = 45;
/** How many one-time backup codes 2-step login gives you. */
export const BACKUP_CODES = 10;

/** A random 6-digit code, with leading zeros ("048213"). */
export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Only the hash of a code is stored, so a database copy can't be used to log in. */
export function hashCode(code: string): string {
  return createHash('sha256').update(code.replace(/\s|-/g, '').toLowerCase()).digest('hex');
}

/** Compares two hashes in constant time. */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** "mo…@gmail.com": enough to recognise your address, not enough to read it out. */
export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 2)}…@${domain}`;
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Authenticator apps read the secret in base32. */
export function toBase32(bytes: Buffer): string {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5)
    out += BASE32.charAt(parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2));
  return out;
}

export function fromBase32(text: string): Buffer {
  let bits = '';
  for (const char of text.toUpperCase().replace(/=+$/, '')) {
    const value = BASE32.indexOf(char);
    if (value < 0) throw new Error('Not base32');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** A new 2-step secret (160 bits, as authenticator apps expect), in base32. */
export function newTotpSecret(): string {
  return toBase32(randomBytes(20));
}

/** The 6-digit code for one 30-second step (RFC 6238 with SHA-1, what every app uses). */
export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const value = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, '0');
}

/** True when the code fits now, or 30 seconds before or after (phone clocks drift a little). */
export function totpOk(secret: string, code: string, now = Date.now()): boolean {
  const step = Math.floor(now / 30_000);
  const given = code.replace(/\s/g, '');
  return [-1, 0, 1].some((drift) =>
    sameHash(hashCode(totpAt(secret, step + drift)), hashCode(given)),
  );
}

/** The link an authenticator app opens (and the QR code holds). */
export function otpauthUrl(secret: string, email: string, issuer = 'Job Search Hunter'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/** Ten backup codes like "k7m2-q9xd", each usable once. */
export function newBackupCodes(): string[] {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const pick = () => letters[randomInt(0, letters.length)] ?? 'a';
  return Array.from({ length: BACKUP_CODES }, () => {
    const part = () => Array.from({ length: 4 }, pick).join('');
    return `${part()}-${part()}`;
  });
}
