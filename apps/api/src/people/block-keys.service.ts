import { createHash, createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** What a "do not contact" entry can be about: the email, or the name at a company. */
export interface BlockSubject {
  email: string | null;
  nameKey: string;
}

/** The name key at any company: used when a person has no company and no email (L2). */
export const ANY_COMPANY = '*';

/**
 * The keys behind "do not contact". Only a code made from the email (or the name at a company)
 * is stored, never the address or name itself.
 *
 * The code is an HMAC-SHA256 with a secret only the server knows (L5): someone with a copy of
 * the database alone cannot test a guessed address against it. It is still personal data in law
 * (pseudonymous, not anonymous), because the server can recompute it for a known address.
 * Entries written before this change used plain SHA-256; they are still matched, and they go
 * when the user clears the list or unblocks the address.
 */
@Injectable()
export class BlockKeys {
  private readonly logger = new Logger(BlockKeys.name);
  private readonly secret: Buffer;

  constructor(config: ConfigService) {
    const own = config.get<string>('PEOPLE_HASH_KEY') ?? '';
    const login = config.get<string>('JWT_SECRET') ?? '';
    if (!own && !login) {
      // Never the value: only that the setting is missing.
      this.logger.warn('PEOPLE_HASH_KEY and JWT_SECRET are not set: using a development secret');
    }
    // A key of its own, derived like the Gmail token key, so it is never the login secret itself.
    this.secret = createHash('sha256')
      .update(`people-block:${own || login || 'dev-only-secret-change-me'}`)
      .digest();
  }

  /** The texts that are coded: the email, and the name at each company given. */
  static texts(subject: BlockSubject, companies: (number | typeof ANY_COMPANY)[]): string[] {
    const texts = companies.map((company) => `name:${subject.nameKey}|company:${company}`);
    if (subject.email) texts.push(`email:${subject.email.trim().toLowerCase()}`);
    return texts;
  }

  /** The codes to store for a new block. */
  forBlock(subject: BlockSubject, companies: (number | typeof ANY_COMPANY)[]): string[] {
    return BlockKeys.texts(subject, companies).map((text) => this.hmac(text));
  }

  /** Every code that blocks this person, new and old style, for a lookup or a removal. */
  forLookup(subject: BlockSubject, companies: (number | typeof ANY_COMPANY)[]): string[] {
    return BlockKeys.texts(subject, companies).flatMap((text) => [
      this.hmac(text),
      createHash('sha256').update(text).digest('hex'),
    ]);
  }

  private hmac(text: string): string {
    return createHmac('sha256', this.secret).update(text).digest('hex');
  }
}
