import { createHash, randomUUID } from 'node:crypto';

/** What one outreach email is made of. */
export interface MailParts {
  from: string;
  to: string;
  subject: string;
  /** The message text and its source line, as approved. */
  body: string;
  sourceLine: string;
}

/** No line breaks in a header: a "\r\nBcc: …" in a subject must never add a header. */
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ').trim();

/** A header value in UTF-8 when it is not plain ASCII (RFC 2047). */
function encodeHeader(text: string): string {
  const clean = oneLine(text);
  // Printable ASCII only (space to tilde) can go as it is.
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/** Text and source line as they are sent: one blank line between them. */
export function mailText(parts: Pick<MailParts, 'body' | 'sourceLine'>): string {
  return parts.sourceLine.trim() === '' ? parts.body : `${parts.body}\n\n${parts.sourceLine}`;
}

/**
 * sha256 of what you approved (address, subject, text, source line). The send job checks it
 * again just before sending: a changed text or address stops it (G3).
 */
export function textHash(parts: Omit<MailParts, 'from'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify([parts.to.trim().toLowerCase(), parts.subject, parts.body, parts.sourceLine]),
    )
    .digest('hex');
}

/** Our own Message-ID: random, on the sender's domain, so Sent can be searched for it (G2). */
export function newMailId(from: string): string {
  const domain = from.split('@')[1] ?? 'localhost';
  return `<jsh.${randomUUID()}@${oneLine(domain)}>`;
}

/** The whole RFC 2822 message: plain text in UTF-8, base64 body so any text is safe. */
export function buildMime(parts: MailParts, mailId: string, now = new Date()): string {
  const text = mailText(parts).replace(/\r?\n/g, '\r\n');
  const body = Buffer.from(text, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    `From: ${oneLine(parts.from)}`,
    // A draft may have no address yet: you add it in Gmail before you press Send.
    ...(parts.to.trim() ? [`To: ${oneLine(parts.to)}`] : []),
    `Subject: ${encodeHeader(parts.subject)}`,
    `Message-ID: ${mailId}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}
