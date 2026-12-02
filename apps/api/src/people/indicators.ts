import type { ContactRoleKind, ContactSource } from '../generated/prisma/client';

/**
 * The three separate indicators of a contact. They are never added up into one score: each
 * answers a different question and the page shows all three.
 */
export type Level = 'HIGH' | 'MEDIUM' | 'LOW';
export type Freshness = 'FRESH' | 'AGING' | 'OLD';

/**
 * Sort order for role relevance: the person the ad names first, then the hiring team's leaders,
 * recruiters, general HR, anyone else, and last the legal representatives from an Impressum (they
 * run the company, they are not the hiring manager).
 */
const ROLE_RANK: Record<ContactRoleKind, number> = {
  JOB_AD: 5,
  HIRING_LEAD: 4,
  RECRUITER: 3,
  HR: 2,
  OTHER: 1,
  LEGAL: 0,
};

export function roleRank(kind: ContactRoleKind): number {
  return ROLE_RANK[kind];
}

/** Role relevance: how close the person's role is to this job. */
export function roleRelevance(kind: ContactRoleKind): Level {
  const rank = ROLE_RANK[kind];
  if (rank >= 4) return 'HIGH';
  return rank >= 2 ? 'MEDIUM' : 'LOW';
}

/** What a job title says about the person's role, for people the user adds or a page lists. */
export function roleKindFromTitle(title: string | null | undefined): ContactRoleKind {
  const t = title ?? '';
  if (RECRUITER_WORDS.test(t)) return 'RECRUITER';
  if (HR_WORDS.test(t)) return 'HR';
  // The person who runs the whole company is not this job's hiring manager.
  if (TOP_WORDS.test(t)) return 'OTHER';
  return LEAD_WORDS.test(t) ? 'HIRING_LEAD' : 'OTHER';
}

const RECRUITER_WORDS = /recruit|talent acquisition|talent partner/iu;
const HR_WORDS =
  /\bhr\b|human resources|personal(?!entwickler)|people (?:&|and) culture|people partner/iu;
const TOP_WORDS =
  /geschäftsführ|geschaeftsfuehr|\bceo\b|chief executive|founder|gründer|inhaber|owner|vorstand|managing director/iu;
const LEAD_WORDS =
  /head|lead|leiter|leitung|chief (?:technology|technical|product|data|information)|\bc[tpdi]o\b|director|direktor|\bvp\b|vice president|engineering manager|team ?manager/iu;

interface EvidenceLike {
  source: ContactSource;
  url: string;
  quoteMatched: boolean;
}

/** The site a proof came from: two pages of one site are not independent sources. */
function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Evidence confidence: how sure we are that the person and their role are real. Two independent
 * sources whose words were found = high, one = medium. Something only you added, or a quote that
 * was not found in the page, is low: it may be right, but we could not check it.
 */
export function evidenceConfidence(evidence: EvidenceLike[]): Level {
  const sources = new Set(
    evidence
      .filter((e) => e.quoteMatched && e.source !== 'USER_ADDED')
      .map((e) => `${e.source}|${siteOf(e.url)}`),
  );
  if (sources.size >= 2) return 'HIGH';
  return sources.size === 1 ? 'MEDIUM' : 'LOW';
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Evidence freshness: the age of the newest proof. Old proof is shown as old, never hidden. */
export function freshness(newest: Date, now = new Date()): { days: number; level: Freshness } {
  const days = Math.max(0, Math.floor((now.getTime() - newest.getTime()) / DAY_MS));
  if (days <= 30) return { days, level: 'FRESH' };
  return { days, level: days <= 90 ? 'AGING' : 'OLD' };
}
