import type { ContactRoleKind, ContactSource } from '../generated/prisma/client';
import type { Freshness, Level } from './indicators';
import { evidenceConfidence, freshness } from './indicators';
import { adLines } from './job-ad-contacts';
import { nameKey } from './name-key';

/**
 * Phase 2.1 Contact Intelligence: why a person is suggested for a job. Rules only, no AI, so it
 * works without a key and the same input always gives the same answer. Everything here is worked
 * out when the page asks for it, from the contact, their proof and the job: nothing is stored.
 *
 * The three indicators stay separate (role relevance, evidence confidence, evidence freshness).
 * Nothing in this file adds them up.
 */

/** A finer role than ContactRoleKind, read from the title and the job ad's own words. */
export type RoleDetail =
  | 'HIRING_MANAGER'
  | 'ENGINEERING_MANAGER'
  | 'HEAD_OF_ENGINEERING'
  | 'HEAD_OF_TEAM'
  | 'CTO'
  | 'TEAM_LEAD'
  | 'TECH_RECRUITER'
  | 'TALENT_ACQUISITION'
  | 'RECRUITER'
  | 'HR_GENERAL'
  | 'LEGAL_REP'
  | 'OTHER';

/** How the person's team fits the job's team. UNKNOWN never counts against them. */
export type TeamMatch = 'SAME' | 'RELATED' | 'OTHER' | 'UNKNOWN';

/** Why a person is suggested, or a warning about their proof. The apps turn codes into text. */
export type ReasonCode =
  /** The job ad names them as the manager for this role (the only code that may say "manager"). */
  | 'AD_HIRING_MANAGER'
  /** The job ad names them as the contact for this role. */
  | 'AD_CONTACT'
  /** Leads a team that matches this job (`team` when the title names it). */
  | 'TEAM_LEADER'
  /** Leads a team close to this job's team. */
  | 'LEADER_RELATED_TEAM'
  /** Leads a different team. */
  | 'LEADER_OTHER_TEAM'
  /** CTO or head of engineering, team not known. */
  | 'SENIOR_TECH'
  | 'TECH_RECRUITER'
  | 'RECRUITER'
  /** General HR, an Impressum representative or anyone else: the link to this job is weak. */
  | 'GENERAL'
  /** Warning: the newest proof is old (`days`). */
  | 'OLD_EVIDENCE'
  /** Warning: only you added it, or the words were not found again, so we could not check it. */
  | 'UNCHECKED'
  /** You corrected their role for this job; the rules use your choice. */
  | 'YOU_SAID';

export interface Reason {
  code: ReasonCode;
  /** The proof this reason rests on, so the page can link "why" to the exact words. */
  evidenceId: number | null;
  /** The team family for team codes, e.g. "FRONTEND". */
  team: string | null;
  /** Age in days for OLD_EVIDENCE. */
  days: number | null;
}

// ---------- role detail ----------

/**
 * Words in a job ad that make someone this role's manager. Only these allow AD_HIRING_MANAGER.
 * "Fachlicher Ansprechpartner" is left out on purpose: it is often a team member, not the boss.
 */
const MANAGER_PHRASE =
  /hiring manager|\breport(?:s|ing)? (?:directly )?to\b|\byour (?:future |new |direct )?(?:manager|line manager|team lead|lead)\b|\bdirect manager\b|zukünftige[nrs]? (?:führungskraft|vorgesetzte[nr]?|teamleit(?:er|erin|ung)|chef(?:in)?)|ihre[nrs]? (?:direkte[nr]? )?(?:führungskraft|vorgesetzte[nr]?)|\bberichte(?:n|st|t)? (?:(?:du|sie|direkt) )*an\b|disziplinarisch/iu;

const RECRUITER_WORDS = /recruit|talent acquisition|talent partner|talent scout|sourcer/iu;
const TECH_WORDS =
  /\btech|\bit[- ]|\bit\b|engineer|software|developer|entwickl|digital|informatik|data|devops/iu;
const TALENT_ACQUISITION = /talent acquisition/iu;
const HR_WORDS =
  /\bhr\b|human resources|personal(?!entwickler)|people (?:&|and) culture|people partner|people operations/iu;
const CTO_WORDS =
  /\bcto\b|chief technology|chief technical|technische[rn]? geschäftsführ|technische[rn]? leiter|vp of technology/iu;
const HEAD_OF_ENGINEERING =
  /head of (?:software )?engineering|\bvp,? (?:of )?engineering|vice president,? (?:of )?engineering|director,? (?:of )?(?:software )?engineering|engineering director|leiter(?:in)? (?:der )?(?:software-? ?)?entwicklung|leitung (?:der )?(?:software-? ?)?entwicklung|entwicklungsleiter(?:in)?|bereichsleiter(?:in)? (?:it|entwicklung|software)/iu;
const ENGINEERING_MANAGER =
  /engineering manager|development manager|software manager|teamleiter(?:in)? (?:der )?(?:software-? ?)?entwicklung|teamleitung (?:der )?(?:software-? ?)?entwicklung/iu;
const TEAM_LEAD =
  /team ?lead|tech(?:nical)? lead|lead (?:developer|engineer|entwickler)|teamleiter|teamleitung|squad lead|chapter lead/iu;
const LEADER_WORDS =
  /head|leiter|leitung|chief (?:product|data|information|digital)|\bc[pdi]o\b|director|direktor|\bvp\b|vice president|team ?manager|\bit[- ]manager/iu;
/** The person who runs the whole company is not this job's hiring manager. */
const TOP_WORDS =
  /geschäftsführ|geschaeftsfuehr|\bceo\b|chief executive|founder|gründer|inhaber|owner|vorstand|managing director/iu;

/** True when the job ad says, next to their name, that this person manages the role. */
export function namedAsManager(name: string, quotes: string[], adText: string | null): boolean {
  if (quotes.some((quote) => MANAGER_PHRASE.test(quote))) return true;
  if (!adText) return false;
  const key = nameKey(name);
  if (!key) return false;
  const lines = adLines(adText);
  return lines.some(
    (line, i) =>
      nameKey(line).includes(key) &&
      (MANAGER_PHRASE.test(line) || MANAGER_PHRASE.test(lines[i - 1] ?? '')),
  );
}

/** The finer role. `managerNamed` comes from namedAsManager. */
export function roleDetail(
  kind: ContactRoleKind,
  title: string | null,
  managerNamed: boolean,
): RoleDetail {
  if (managerNamed) return 'HIRING_MANAGER';
  if (kind === 'LEGAL') return 'LEGAL_REP';
  const t = title ?? '';
  if (RECRUITER_WORDS.test(t) || (kind === 'RECRUITER' && !t)) {
    if (TECH_WORDS.test(t)) return 'TECH_RECRUITER';
    return TALENT_ACQUISITION.test(t) ? 'TALENT_ACQUISITION' : 'RECRUITER';
  }
  if (HR_WORDS.test(t) || (kind === 'HR' && !t)) return 'HR_GENERAL';
  if (CTO_WORDS.test(t)) return 'CTO';
  if (TOP_WORDS.test(t)) return 'OTHER';
  // "Teamleiterin Softwareentwicklung" leads one team: check it before "Leiter ... Entwicklung".
  if (ENGINEERING_MANAGER.test(t)) return 'ENGINEERING_MANAGER';
  if (HEAD_OF_ENGINEERING.test(t)) return 'HEAD_OF_ENGINEERING';
  if (TEAM_LEAD.test(t)) return 'TEAM_LEAD';
  if (LEADER_WORDS.test(t)) return 'HEAD_OF_TEAM';
  return 'OTHER';
}

const LEADERS: ReadonlySet<RoleDetail> = new Set([
  'ENGINEERING_MANAGER',
  'HEAD_OF_ENGINEERING',
  'HEAD_OF_TEAM',
  'TEAM_LEAD',
  'CTO',
]);
/** Leaders of engineering as a whole: their team is every engineering team. */
const ENGINEERING_UMBRELLA: ReadonlySet<RoleDetail> = new Set([
  'ENGINEERING_MANAGER',
  'HEAD_OF_ENGINEERING',
  'CTO',
]);

// ---------- team match ----------

/** "Engineering" alone: a software role or leader, team not named. */
const ENGINEERING = 'ENGINEERING';

/** Team families, from words in a title (English and German). */
const FAMILIES: [string, RegExp][] = [
  ['FRONTEND', /front-?end|\breact\b(?! native)|angular|\bvue|\bweb\b|\bui\b|web-?entwickl/iu],
  ['BACKEND', /back-?end|\bapi\b|\bjava\b|\.net|\bc#|golang|\bnode|\bphp\b|\bserver/iu],
  ['FULLSTACK', /full-?stack/iu],
  ['MOBILE', /mobile|\bios\b|android|flutter|react native|\bapp-?entwickl/iu],
  [
    'DATA',
    /\bdata\b|daten|analytics|analyst|machine learning|\bml\b|\bai\b|\bki\b|business intelligence|\bbi\b/iu,
  ],
  [
    'PLATFORM',
    /platform|plattform|devops|infrastructure|infrastruktur|\bcloud|\bsre\b|site reliability|system ?admin/iu,
  ],
  ['QA', /\bqa\b|quality assurance|qualitätssicherung|\btest(?:ing|er|automation)?\b/iu],
  ['SECURITY', /security|sicherheit|\bsoc\b/iu],
  ['PRODUCT', /\bproduct|\bprodukt/iu],
  ['DESIGN', /design|\bux\b/iu],
  ['SALES', /\bsales|vertrieb|account exec|business development/iu],
  ['MARKETING', /marketing|growth|\bbrand/iu],
  ['FINANCE', /financ|finanz|accounting|buchhaltung|controlling|controller/iu],
  ['OPERATIONS', /operations|logisti|supply chain|einkauf|procurement/iu],
  ['CUSTOMER', /customer|kundenservice|kundenbetreuung|\bsupport\b/iu],
  [ENGINEERING, /engineer|developer|entwickler|entwicklung|software|programmier|informatik/iu],
];

const TECH_FAMILIES: ReadonlySet<string> = new Set([
  'FRONTEND',
  'BACKEND',
  'FULLSTACK',
  'MOBILE',
  'DATA',
  'PLATFORM',
  'QA',
  'SECURITY',
  ENGINEERING,
]);

/** Pairs of teams that work closely together (order does not matter). */
const RELATED_PAIRS = new Set(
  [
    'FRONTEND|FULLSTACK',
    'BACKEND|FULLSTACK',
    'FRONTEND|MOBILE',
    'FRONTEND|DESIGN',
    'BACKEND|PLATFORM',
    'BACKEND|DATA',
    'PLATFORM|SECURITY',
    'PRODUCT|DESIGN',
    'SALES|MARKETING',
    'SALES|CUSTOMER',
  ].flatMap((pair) => [pair, pair.split('|').reverse().join('|')]),
);

/** The team families a text names. */
export function familiesOf(text: string | null | undefined): Set<string> {
  const found = new Set<string>();
  if (!text) return found;
  for (const [family, words] of FAMILIES) if (words.test(text)) found.add(family);
  return found;
}

/** A job's families: from its title, else from its skills. */
export function jobFamilies(title: string, skills: string[]): Set<string> {
  const fromTitle = familiesOf(title);
  return fromTitle.size > 0 ? fromTitle : familiesOf(skills.join(' '));
}

/** A person's families: from their title, plus all of engineering for engineering leaders. */
export function contactFamilies(title: string | null, detail: RoleDetail): Set<string> {
  const found = familiesOf(title);
  if (ENGINEERING_UMBRELLA.has(detail)) found.add(ENGINEERING);
  return found;
}

const specific = (families: Set<string>) => [...families].filter((f) => f !== ENGINEERING);

/**
 * How the person's team fits the job's team. A side that names no team gives UNKNOWN, which is
 * never held against the person.
 */
export function teamMatch(person: Set<string>, job: Set<string>): TeamMatch {
  if (person.size === 0 || job.size === 0) return 'UNKNOWN';
  const mine = specific(person);
  const theirs = specific(job);
  if (mine.length > 0 && theirs.length > 0) {
    if (mine.some((f) => theirs.includes(f))) return 'SAME';
    if (mine.some((a) => theirs.some((b) => RELATED_PAIRS.has(`${a}|${b}`)))) return 'RELATED';
    return 'OTHER';
  }
  if (mine.length === 0 && theirs.length === 0) return 'SAME';
  // One side says only "engineering": it covers the tech teams, not sales or finance.
  if (mine.length === 0) return theirs.some((f) => TECH_FAMILIES.has(f)) ? 'SAME' : 'OTHER';
  return mine.some((f) => TECH_FAMILIES.has(f)) ? 'RELATED' : 'OTHER';
}

// ---------- role relevance ----------

/**
 * Role relevance for one job. The first rule that fits wins:
 * the ad names them (manager or contact) = HIGH; a team leader whose team matches or is not
 * known = HIGH, a close team = MEDIUM, another team = LOW; the CTO = MEDIUM (senior, but rarely
 * the person who hires for one team); recruiters and HR = MEDIUM; anyone else and Impressum
 * representatives = LOW.
 */
export function relevanceFor(detail: RoleDetail, kind: ContactRoleKind, team: TeamMatch): Level {
  if (detail === 'HIRING_MANAGER' || kind === 'JOB_AD') return 'HIGH';
  if (detail === 'CTO') return 'MEDIUM';
  if (LEADERS.has(detail)) {
    if (team === 'SAME' || team === 'UNKNOWN') return 'HIGH';
    return team === 'RELATED' ? 'MEDIUM' : 'LOW';
  }
  switch (detail) {
    case 'TECH_RECRUITER':
    case 'TALENT_ACQUISITION':
    case 'RECRUITER':
    case 'HR_GENERAL':
      return 'MEDIUM';
    default:
      return 'LOW';
  }
}

// ---------- reasons ----------

/**
 * The finer role when you corrected their role for this job: your choice wins over the title
 * and the proof. A title still says which kind of recruiter or leader they are.
 */
export function correctedDetail(
  kind: ContactRoleKind,
  title: string | null,
  managerNamed: boolean,
): RoleDetail {
  const t = title ?? '';
  switch (kind) {
    case 'RECRUITER':
      return RECRUITER_WORDS.test(t) && TECH_WORDS.test(t) ? 'TECH_RECRUITER' : 'RECRUITER';
    case 'HR':
      return 'HR_GENERAL';
    case 'OTHER':
    case 'LEGAL':
      return 'OTHER';
    case 'HIRING_LEAD': {
      const detail = roleDetail(kind, title, managerNamed);
      return LEADERS.has(detail) || detail === 'HIRING_MANAGER' ? detail : 'HEAD_OF_TEAM';
    }
    case 'JOB_AD':
      return roleDetail(kind, title, managerNamed);
  }
}

interface EvidenceRow {
  id: number;
  source: ContactSource;
  url: string;
  quote: string;
  quoteMatched: boolean;
  jobId: string | null;
  readAt: Date;
}

/** The main reason: what the proof says about this person and this job. */
function mainReason(detail: RoleDetail, kind: ContactRoleKind, team: TeamMatch): ReasonCode {
  if (detail === 'HIRING_MANAGER') return 'AD_HIRING_MANAGER';
  if (kind === 'JOB_AD') return 'AD_CONTACT';
  if (detail === 'CTO') return 'SENIOR_TECH';
  if (LEADERS.has(detail)) {
    if (team === 'RELATED') return 'LEADER_RELATED_TEAM';
    if (team === 'OTHER') return 'LEADER_OTHER_TEAM';
    if (team === 'UNKNOWN' && ENGINEERING_UMBRELLA.has(detail)) return 'SENIOR_TECH';
    return 'TEAM_LEADER';
  }
  if (detail === 'TECH_RECRUITER') return 'TECH_RECRUITER';
  if (detail === 'TALENT_ACQUISITION' || detail === 'RECRUITER') return 'RECRUITER';
  return 'GENERAL';
}

/** The team name worth showing in a team reason: the person's own team that the job shares. */
function shownTeam(person: Set<string>, job: Set<string>): string | null {
  const mine = specific(person);
  return mine.find((f) => job.has(f)) ?? mine.at(0) ?? null;
}

export interface ContactInsightInput {
  name: string;
  title: string | null;
  roleKind: ContactRoleKind;
  /** Your correction for this job ("Recruiter", "Not this team"); it wins over the proof. */
  roleKindByUser?: ContactRoleKind | null;
  /** Newest first. */
  evidence: EvidenceRow[];
  lastActivityAt: Date;
  job: { id: string; title: string; skills: string[]; description: string | null };
}

export interface ContactInsight {
  roleDetail: RoleDetail;
  teamMatch: TeamMatch;
  roleRelevance: Level;
  evidenceConfidence: Level;
  freshness: Freshness;
  freshnessDays: number;
  reasons: Reason[];
}

/** Everything the People tab shows about one person on one job, worked out from stored facts. */
export function contactInsight(input: ContactInsightInput, now = new Date()): ContactInsight {
  const { evidence, job } = input;
  const adProof = evidence.filter((e) => e.source === 'JOB_AD' && e.jobId === job.id);
  const matchedAd = adProof.filter((e) => e.quoteMatched);
  const managerNamed =
    matchedAd.length > 0 &&
    namedAsManager(
      input.name,
      matchedAd.map((e) => e.quote),
      job.description,
    );
  const kind = input.roleKindByUser ?? input.roleKind;
  const detail = input.roleKindByUser
    ? correctedDetail(kind, input.title, managerNamed)
    : roleDetail(kind, input.title, managerNamed);
  const person = contactFamilies(input.title, detail);
  const theJob = jobFamilies(job.title, job.skills);
  const team = teamMatch(person, theJob);
  const relevance = relevanceFor(detail, kind, team);
  const confidence = evidenceConfidence(evidence);
  const newest = evidence[0]?.readAt ?? input.lastActivityAt;
  const fresh = freshness(newest, now);

  const code = mainReason(detail, kind, team);
  const isAd = code === 'AD_HIRING_MANAGER' || code === 'AD_CONTACT';
  const proof =
    (isAd ? (matchedAd[0] ?? adProof[0]) : undefined) ??
    evidence.find((e) => e.quoteMatched) ??
    evidence[0];
  const teamCode =
    code === 'TEAM_LEADER' || code === 'LEADER_RELATED_TEAM' || code === 'LEADER_OTHER_TEAM';
  const reasons: Reason[] = [
    ...(input.roleKindByUser
      ? [{ code: 'YOU_SAID' as const, evidenceId: null, team: null, days: null }]
      : []),
    {
      code,
      evidenceId: proof?.id ?? null,
      team: teamCode ? shownTeam(person, theJob) : null,
      days: null,
    },
  ];
  if (fresh.level === 'OLD') {
    reasons.push({
      code: 'OLD_EVIDENCE',
      evidenceId: evidence[0]?.id ?? null,
      team: null,
      days: fresh.days,
    });
  }
  if (confidence === 'LOW') {
    reasons.push({
      code: 'UNCHECKED',
      evidenceId: evidence[0]?.id ?? null,
      team: null,
      days: null,
    });
  }
  return {
    roleDetail: detail,
    teamMatch: team,
    roleRelevance: relevance,
    evidenceConfidence: confidence,
    freshness: fresh.level,
    freshnessDays: fresh.days,
    reasons,
  };
}

// ---------- recommended ----------

/** At most this many people per job get the gold "Recommended" mark. */
export const MAX_RECOMMENDED = 2;

/**
 * Who is recommended on a list already sorted best first: high role relevance, proof at least
 * medium, and not marked "Not relevant". At most MAX_RECOMMENDED.
 */
export function recommendedIds(
  sorted: { id: number; state: string; roleRelevance: Level; evidenceConfidence: Level }[],
): Set<number> {
  const picked = sorted
    .filter(
      (c) =>
        c.state !== 'NOT_RELEVANT' && c.roleRelevance === 'HIGH' && c.evidenceConfidence !== 'LOW',
    )
    .slice(0, MAX_RECOMMENDED);
  return new Set(picked.map((c) => c.id));
}

// ---------- possibly the same person ----------

/** Why two contacts with the same name might be one person. */
export type SameNameWhy = 'SAME_COMPANY' | 'SAME_EMAIL_DOMAIN' | 'SAME_TITLE';

interface SameNameRow {
  companyId: number | null;
  email: string | null;
  title: string | null;
}

function domainOf(email: string | null): string | null {
  const at = email?.lastIndexOf('@') ?? -1;
  return email && at > 0 ? email.slice(at + 1).toLowerCase() : null;
}

/**
 * What two people with the same name have in common. An empty list means "only the name": they
 * are not shown as possibly the same (a common name at another company is just someone else).
 */
export function sameNameWhy(a: SameNameRow, b: SameNameRow): SameNameWhy[] {
  const why: SameNameWhy[] = [];
  if (a.companyId !== null && a.companyId === b.companyId) why.push('SAME_COMPANY');
  const domain = domainOf(a.email);
  if (domain && domain === domainOf(b.email)) why.push('SAME_EMAIL_DOMAIN');
  const title = nameKey(a.title ?? '');
  if (title && title === nameKey(b.title ?? '')) why.push('SAME_TITLE');
  return why;
}
