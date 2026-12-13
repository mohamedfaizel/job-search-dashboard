import { Injectable } from '@nestjs/common';
import { germanLevelOf, needsMoreGerman } from '../alert-jobs/alert-match';
import { ImportSource } from '../generated/prisma/enums';
import { germanRequirement } from '../insights/german';
import { PrismaService } from '../prisma/prisma.service';
import type { Tip, TipJob } from './tips';
import { FLUENT_GERMAN, germanTip, searchedWords, TITLE_WORD, titleTips } from './tips';

/** The tuner looks at the jobs that came onto your list in this many days. */
const LOOK_BACK_DAYS = 60;
/** Enough jobs for a pattern, without loading the whole list. */
const MAX_JOBS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Search tuner: learns from the jobs you hide (✕) and suggests one change at a time, such as
 * "skip titles with Manager". No AI, so it is free. A yes adds the rule to Profile › Jobs I
 * never want and to every saved search; a no is remembered, so it is not asked again.
 */
@Injectable()
export class SearchTipsService {
  constructor(private readonly prisma: PrismaService) {}

  async tips(userId: number, now = new Date()): Promise<Tip[]> {
    const [profile, searches, answers, listed] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { userId },
        select: { neverTitles: true, skipGerman: true, languages: true },
      }),
      this.prisma.savedSearch.findMany({
        where: { userId },
        select: {
          source: true,
          titles: true,
          skills: true,
          excludeTitles: true,
          skipFluentGerman: true,
        },
      }),
      this.prisma.searchTipAnswer.findMany({
        where: { userId },
        select: { kind: true, value: true },
      }),
      this.prisma.userJob.findMany({
        where: {
          userId,
          addedAt: { gte: new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS) },
          // Jobs your rules already skipped say nothing new.
          job: { hiddenBy: { none: { userId, reason: { not: null } } } },
        },
        orderBy: { addedAt: 'desc' },
        take: MAX_JOBS,
        select: {
          job: {
            select: {
              title: true,
              description: true,
              language: true,
              hiddenBy: { where: { userId }, select: { userId: true } },
            },
          },
        },
      }),
    ]);
    const myGerman = germanLevelOf(profile?.languages ?? []);
    const jobs: TipJob[] = listed.map(({ job }) => ({
      title: job.title,
      hidden: job.hiddenBy.length > 0,
      tooMuchGerman: needsMoreGerman(
        germanRequirement(job.description, job.language).level,
        myGerman,
      ),
    }));
    const answered = new Set(answers.map((a) => `${a.kind}:${a.value}`));
    const leaveOut = searchedWords(searches.flatMap((s) => [s.titles, s.skills]));
    for (const word of profile?.neverTitles ?? []) leaveOut.add(word.toLowerCase());
    for (const search of searches) {
      for (const word of search.excludeTitles) leaveOut.add(word.toLowerCase());
    }
    for (const answer of answers) if (answer.kind === TITLE_WORD) leaveOut.add(answer.value);

    const tips = titleTips(jobs, leaveOut);
    // Only when a rule would still change something: your skip rule, or a JobsPipe search's filter.
    const germanOff =
      !(profile?.skipGerman ?? true) ||
      searches.some((s) => s.source === ImportSource.JOBHUNTER && !s.skipFluentGerman);
    const german = germanOff && !answered.has(`${FLUENT_GERMAN}:`) ? germanTip(jobs) : null;
    return german ? [german, ...tips] : tips;
  }

  /** Your answer to a tip: yes adds the rule everywhere, no is remembered. Both end the tip. */
  async answer(userId: number, kind: string, value: string, accept: boolean): Promise<boolean> {
    const word = kind === TITLE_WORD ? value.trim().toLowerCase() : '';
    await this.prisma.$transaction(async (tx) => {
      if (accept && kind === TITLE_WORD && word) {
        const profile = await tx.profile.findUnique({
          where: { userId },
          select: { neverTitles: true },
        });
        const never = profile?.neverTitles ?? [];
        if (!never.includes(word)) {
          await tx.profile.upsert({
            where: { userId },
            create: { userId, neverTitles: [word] },
            update: { neverTitles: [...never, word] },
            select: { userId: true },
          });
        }
        const searches = await tx.savedSearch.findMany({
          where: { userId, NOT: { excludeTitles: { has: word } } },
          select: { id: true, excludeTitles: true },
        });
        for (const search of searches) {
          await tx.savedSearch.update({
            where: { id: search.id },
            data: { excludeTitles: [...search.excludeTitles, word] },
          });
        }
      }
      if (accept && kind === FLUENT_GERMAN) {
        await tx.profile.upsert({
          where: { userId },
          create: { userId, skipGerman: true },
          update: { skipGerman: true },
          select: { userId: true },
        });
        await tx.savedSearch.updateMany({
          where: { userId, source: ImportSource.JOBHUNTER },
          data: { skipFluentGerman: true },
        });
      }
      await tx.searchTipAnswer.upsert({
        where: { userId_kind_value: { userId, kind, value: word } },
        create: { userId, kind, value: word, accepted: accept },
        update: { accepted: accept, answeredAt: new Date() },
      });
    });
    return true;
  }
}
