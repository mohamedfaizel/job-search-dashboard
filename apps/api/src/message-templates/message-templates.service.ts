import { BadRequestException, Injectable } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import type { MessageTemplateInput, MessageTemplateModel } from './message-template.model';

export const TEMPLATE_KINDS = ['connect', 'recruiter', 'thanks'] as const;
export const TEMPLATE_LANGUAGES = ['en', 'de'] as const;
/** Longest template. A connection note is cut to LinkedIn's 300 characters by the screens. */
export const MAX_TEMPLATE = 3000;

const SELECT = { kind: true, language: true, body: true, updatedAt: true } as const;

/** The template trimmed, or null when its kind, language or length is wrong. */
export function cleanTemplate(input: MessageTemplateInput): MessageTemplateInput | null {
  const body = input.body.trim();
  const ok =
    (TEMPLATE_KINDS as readonly string[]).includes(input.kind) &&
    (TEMPLATE_LANGUAGES as readonly string[]).includes(input.language) &&
    body.length <= MAX_TEMPLATE;
  return ok ? { kind: input.kind, language: input.language, body } : null;
}

/** Your message templates: the texts the People tab fills for each job and person. */
@Injectable()
export class MessageTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: number): Promise<MessageTemplateModel[]> {
    return this.prisma.messageTemplate.findMany({
      where: { userId },
      select: SELECT,
      orderBy: [{ language: 'asc' }, { kind: 'asc' }],
    });
  }

  /** Saves one template; an empty text deletes it, so the app's own wording comes back. */
  async save(userId: number, input: MessageTemplateInput): Promise<MessageTemplateModel[]> {
    const clean = cleanTemplate(input);
    if (!clean) {
      throw apiError(
        BadRequestException,
        'TEMPLATE_INVALID',
        `A template is "connect", "recruiter" or "thanks", in "en" or "de", with at most ${String(MAX_TEMPLATE)} characters`,
        { max: MAX_TEMPLATE },
      );
    }
    const where = { userId, kind: clean.kind, language: clean.language };
    if (clean.body) {
      await this.prisma.messageTemplate.upsert({
        where: { userId_kind_language: where },
        create: { ...where, body: clean.body },
        update: { body: clean.body },
      });
    } else {
      await this.prisma.messageTemplate.deleteMany({ where });
    }
    return this.list(userId);
  }
}
