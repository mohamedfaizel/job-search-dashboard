import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AI_PROVIDERS, AiCallError, completeWithKey } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import type { AiProvider } from '../generated/prisma/client';
import { factCheck } from '../insights/fact-check';
import { achievementLines } from '../insights/prompt';
import { PrismaService } from '../prisma/prisma.service';
import { FollowUpService } from './outreach/follow-up.service';
import type { PromptInput, Tone } from './outreach/outreach-ai';
import {
  assembleBody,
  checkAnswer,
  factIds,
  jobSnippets,
  maxWords,
  readStructured,
  structuredPrompt,
  withName,
  withoutName,
} from './outreach/outreach-ai';
import { MAX_LINKEDIN_NOTE } from './outreach/outreach-rules';
import type { TemplateInput } from './outreach/outreach-templates';
import { purposeDraft } from './outreach/outreach-templates';
import { syncSentThread } from './outreach/thread-events';
import type { Draft, DraftLanguage, DraftTarget, MyFacts } from './outreach-draft';
import {
  dropNewLinks,
  dropUnknownClaims,
  factsText,
  improvePrompt,
  readImproved,
  templateDraft,
} from './outreach-draft';
import type { ImprovedDraftModel, OutreachDraftInput, OutreachDraftModel } from './people.model';
import { PeopleService } from './people.service';
import { UsageService } from './usage.service';

/** What "Improve with my AI key" gives back for a saved message, before it is saved. */
export interface ImprovedSaved extends Draft {
  removed: string[];
  aiLeftToday: number;
  provider: AiProvider;
}

/** At most this many Story Bank stories go to the AI, each cut to this many characters. */
const MAX_STORIES = 10;
const STORY_CHARS = 600;

/**
 * Message drafts to a person you found. The app only drafts: you copy the text or open your own
 * mail app, then tick "I sent it". The template uses only your profile and Story Bank;
 * "Improve with my AI key" may only use the same facts, and every sentence with a number, skill
 * or language level the fact check cannot find in them is dropped.
 */
@Injectable()
export class OutreachService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly apiKeys: ApiKeysService,
    private readonly usage: UsageService,
    private readonly followUps: FollowUpService,
  ) {}

  async draft(userId: number, input: OutreachDraftInput): Promise<OutreachDraftModel> {
    await this.people.assertEnabled(userId);
    const ctx = await this.context(userId, input);
    const draft = templateDraft(ctx.me, ctx.target, ctx.language);
    return {
      ...draft,
      to: ctx.email,
      language: ctx.language,
      facts: ctx.facts,
      sentAt: ctx.sentAt,
      emailBounced: ctx.bounced,
      aiLeftToday: await this.usage.left(userId, 'AI_IMPROVE'),
      aiDailyLimit: this.usage.limit('AI_IMPROVE'),
    };
  }

  async improve(userId: number, input: OutreachDraftInput): Promise<ImprovedDraftModel> {
    await this.people.assertEnabled(userId);
    const ctx = await this.context(userId, input);
    const draft = templateDraft(ctx.me, ctx.target, ctx.language);
    const { answer, aiLeftToday } = await this.askOwnKey(
      userId,
      improvePrompt(draft, ctx.facts, ctx.target, ctx.language),
    );
    const improved = readImproved(answer);
    if (!improved) {
      throw apiError(BadRequestException, 'AI_CALL_FAILED', 'The AI answer had no email in it', {
        reason: 'The AI answer had no email in it',
      });
    }
    // The template is built only from your facts, so its words ("15 minutes") count as known.
    const sources = [
      ...ctx.facts,
      draft.subject,
      draft.body,
      ctx.target.jobTitle,
      ctx.target.company,
      ctx.target.contactName,
    ];
    const check = (text: string) =>
      factCheck({ resume: text, coverLetter: '', sources, jobSkills: ctx.jobSkills });
    const claims = dropUnknownClaims(improved.body, check(improved.body));
    // Only links and addresses from your own facts may stay (L6). Not those in the draft: its
    // name, title and company come from web pages, so a page could plant a link there.
    const known = ctx.facts;
    const body = dropNewLinks(claims.body, known);
    const subjectOk =
      check(improved.subject).length === 0 &&
      dropNewLinks(improved.subject, known).removed.length === 0;
    return {
      // A subject with an unknown claim or a new link falls back to the template's subject.
      subject: subjectOk ? improved.subject : draft.subject,
      body: body.body,
      sourceLine: draft.sourceLine,
      removed: [...claims.removed, ...body.removed],
      aiLeftToday,
    };
  }

  /**
   * "I sent it" (or undo). Only a note of the date; nothing is sent. Writing to someone is
   * activity (M1): the 90 days of the contact start again, so a person you just wrote to is not
   * deleted a few days later. The person's first message thread is marked sent too, so the
   * follow-up reminders know about it.
   */
  async markSent(userId: number, input: OutreachDraftInput, sent: boolean): Promise<Date | null> {
    await this.people.assertEnabled(userId);
    const link = await this.link(userId, input);
    const sentAt = sent ? new Date() : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.contactJob.update({
        where: { contactId_jobId: { contactId: input.contactId, jobId: input.jobId } },
        data: { sentAt, ...(sent && link.state === 'NEW' ? { state: 'KEPT' } : {}) },
      });
      if (sentAt) {
        await tx.contact.updateMany({
          where: { id: input.contactId, userId },
          data: { lastActivityAt: sentAt },
        });
      }
      const waiting = await syncSentThread(tx, {
        userId,
        contactId: input.contactId,
        jobId: input.jobId,
        roleKind: link.roleKindByUser ?? link.roleKind,
        hasEmail: link.contact.email !== null,
        language: draftLanguage(input.language, link.job.language),
        sentAt,
        linkSentAt: link.sentAt,
      });
      if (waiting) await this.followUps.schedule(tx, waiting);
    });
    return sentAt;
  }

  /**
   * The template text for one step of a saved message, for its kind and channel: step 0 is the
   * first message, 1 and 2 are follow-ups that refer to it. Built only from your own facts.
   */
  async templateFor(
    userId: number,
    input: OutreachDraftInput,
    template: TemplateInput,
  ): Promise<Draft> {
    const ctx = await this.context(userId, input);
    return purposeDraft(template, ctx.me, ctx.target, ctx.language);
  }

  /**
   * "Improve with my AI key" for a saved message (spec 12): one paid call, a JSON answer with
   * fact ids, every sentence checked. The contact's name never goes to the AI (D6). A broken
   * answer is AI_ANSWER_INVALID and is not retried, so it never costs a second call.
   */
  async improveSaved(
    userId: number,
    input: OutreachDraftInput,
    request: {
      template: TemplateInput;
      tone: Tone | null;
      current: { subject: string; body: string; sourceLine: string };
      earlier: string[];
      relationAllowed: boolean;
    },
  ): Promise<ImprovedSaved> {
    const ctx = await this.context(userId, input);
    const name = ctx.target.contactName;
    const facts = {
      F: ctx.facts.map((f) => withoutName(f, name)),
      U: request.template.relationNote ? [request.template.relationNote] : [],
      J: jobSnippets(ctx.description, name),
    };
    const { purpose, channel, step } = request.template;
    const prompt: PromptInput = {
      purpose,
      channel,
      language: ctx.language,
      step,
      tone: request.tone,
      jobTitle: ctx.target.jobTitle,
      company: ctx.target.company,
      roleWords: ctx.roleWords,
      facts,
      earlier: request.earlier.map((text) => withoutName(text, name)),
      current: {
        subject: withoutName(request.current.subject, name),
        body: withoutName(request.current.body, name),
      },
    };
    const { answer, aiLeftToday, provider } = await this.askOwnKey(
      userId,
      structuredPrompt(prompt),
      700,
    );
    const parsed = readStructured(answer);
    if (!parsed) {
      throw apiError(
        BadRequestException,
        'AI_ANSWER_INVALID',
        'The AI answer was not in the right shape. Your draft is kept.',
      );
    }
    const checked = checkAnswer({
      answer: parsed,
      ids: factIds(facts),
      company: ctx.target.company,
      jobSkills: ctx.jobSkills,
      relationAllowed: request.relationAllowed,
      factCheck: (text, sources) =>
        factCheck({ resume: text, coverLetter: '', sources, jobSkills: ctx.jobSkills }),
      common: [
        prompt.current.subject,
        prompt.current.body,
        ctx.target.jobTitle,
        ctx.target.company,
      ],
    });
    const noteRoom =
      channel === 'LINKEDIN' && purpose === 'LINKEDIN_CONNECT' && step === 0
        ? MAX_LINKEDIN_NOTE - request.current.sourceLine.length - 1
        : Infinity;
    const signature = purpose === 'LINKEDIN_CONNECT' ? '' : ctx.me.name;
    const built = assembleBody(checked, maxWords(purpose, step), signature, noteRoom);
    return {
      subject:
        channel === 'LINKEDIN' ? '' : withName(checked.subject, name) || request.current.subject,
      body: withName(built.body, name),
      sourceLine: request.current.sourceLine,
      removed: built.removed.map((text) => withName(text, name)),
      aiLeftToday,
      provider,
    };
  }

  private async link(userId: number, input: OutreachDraftInput) {
    const link = await this.prisma.contactJob.findFirst({
      where: { userId, contactId: input.contactId, jobId: input.jobId },
      include: {
        contact: {
          include: { evidence: { orderBy: { readAt: 'desc' } }, emailChecks: true },
        },
        job: {
          select: {
            title: true,
            language: true,
            skills: true,
            description: true,
            company: { select: { name: true } },
          },
        },
      },
    });
    if (!link) throw apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not yours');
    return link;
  }

  /** Everything a draft needs: the person, the job, and only your own saved facts. */
  private async context(userId: number, input: OutreachDraftInput) {
    const link = await this.link(userId, input);
    const [user, profile, stories] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
      this.prisma.profile.findUnique({ where: { userId } }),
      this.prisma.story.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: MAX_STORIES,
      }),
    ]);
    const { contact, job } = link;
    const proof =
      contact.evidence.find((e) => e.jobId === input.jobId) ?? contact.evidence.at(0) ?? null;
    if (!proof) throw apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact has no proof');

    const mine = new Set((profile?.skills ?? []).map((s) => s.toLowerCase()));
    const skills = job.skills.filter((s) => mine.has(s.toLowerCase()));
    const jobWords = new Set(job.skills.map((s) => s.toLowerCase()));
    const story =
      stories.find((s) => s.result && s.tags.some((tag) => jobWords.has(tag.toLowerCase()))) ??
      stories.find((s) => s.result);
    const achievements = achievementLines(profile?.achievements ?? '');
    const fullName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ');
    const me: MyFacts = {
      name: fullName || user.name,
      headline: profile?.headline ?? '',
      yearsExperience: profile?.yearsExperience ?? null,
      skills,
      example: story?.result ?? achievements.at(0) ?? '',
    };
    const target: DraftTarget = {
      jobTitle: job.title,
      company: job.company.name,
      contactName: contact.name,
      source: proof.source,
      sourceUrl: proof.url,
      readAt: proof.readAt,
      hasEmail: contact.email !== null,
    };
    const storyLines = stories.map((s) =>
      [s.title, s.situation, s.task, s.action, s.result]
        .filter(Boolean)
        .join(' ')
        .slice(0, STORY_CHARS),
    );
    return {
      me,
      target,
      language: draftLanguage(input.language, job.language),
      facts: factsText(me, storyLines, achievements),
      jobSkills: job.skills,
      email: contact.email,
      bounced: contact.emailChecks.some((c) => c.state === 'BOUNCED'),
      sentAt: link.sentAt,
      description: job.description,
      // Their title in words, for the AI's ABOUT block; never their name.
      roleWords: contact.title ?? '',
    };
  }

  /**
   * One paid call with your own key. It is counted in the database first (H3): at most the daily
   * limit per user, even when many requests arrive at once. A call counts once it starts, also
   * when the AI then fails, because the provider may already have charged for it.
   */
  private async askOwnKey(
    userId: number,
    prompt: string,
    maxTokens = 1024,
  ): Promise<{ answer: string; aiLeftToday: number; provider: AiProvider }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { aiProvider: true },
    });
    const provider = AI_PROVIDERS[user.aiProvider];
    const saved = await this.apiKeys.aiKey(userId, provider.kind);
    if (!saved) {
      throw apiError(BadRequestException, 'AI_KEY_MISSING', 'Save your AI key in Settings first');
    }
    const aiLeftToday = await this.usage.take(userId, 'AI_IMPROVE');
    if (aiLeftToday === null) {
      const limit = this.usage.limit('AI_IMPROVE');
      throw apiError(
        BadRequestException,
        'AI_DAILY_LIMIT',
        `You used all ${limit} AI improvements for today. The template draft still works.`,
        { limit },
      );
    }
    try {
      const answer = await completeWithKey(
        user.aiProvider,
        saved.key,
        saved.model ?? provider.defaultModel,
        prompt,
        { maxTokens },
      );
      return { answer, aiLeftToday, provider: user.aiProvider };
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      throw apiError(BadRequestException, 'AI_CALL_FAILED', error.message, {
        reason: error.message,
      });
    }
  }
}

/** The language you picked, else the ad's: German ads get German drafts, others English. */
export function draftLanguage(
  picked: string | undefined,
  adLanguage: string | null,
): DraftLanguage {
  if (picked === 'de' || picked === 'en') return picked;
  return adLanguage === 'de' ? 'de' : 'en';
}
