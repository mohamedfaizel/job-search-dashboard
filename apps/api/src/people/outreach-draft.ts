import type { ContactSource } from '../generated/prisma/client';
import type { FactFinding } from '../insights/fact-check';

/** Drafts are written in German (polite "Sie") or English. */
export type DraftLanguage = 'en' | 'de';

/** Only facts you saved yourself: your profile and your Story Bank. Nothing else goes in. */
export interface MyFacts {
  name: string;
  headline: string;
  yearsExperience: number | null;
  /** The job's skills that are in your profile, most important first. */
  skills: string[];
  /** One true result: from a Story Bank story, or the first line of your achievements. */
  example: string;
}

export interface DraftTarget {
  jobTitle: string;
  company: string;
  contactName: string;
  /** Where we found them (the newest proof), for the "where your details came from" line. */
  source: ContactSource;
  sourceUrl: string;
  readAt: Date;
  hasEmail: boolean;
}

export interface Draft {
  subject: string;
  body: string;
  /** GDPR Art. 14: where their details came from and how to object. Always kept. */
  sourceLine: string;
}

/** "Data Analyst (m/w/d)" → "Data Analyst": the gender tag belongs in ads, not in messages. */
function plainTitle(title: string): string {
  return title.replaceAll(/\s*\((?:[mwfdx*]\s*\/\s*){1,3}[mwfdx*]\)/gi, '').trim();
}

function listed(items: string[], language: DraftLanguage): string {
  const and = language === 'de' ? 'und' : 'and';
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1) ?? ''}`;
}

const WHERE: Record<DraftLanguage, Record<ContactSource, string>> = {
  en: {
    JOB_AD: 'in the job ad',
    TEAM_PAGE: 'on the team page',
    CAREER_PAGE: 'on the career page',
    IMPRESSUM: 'in the Impressum',
    USER_ADDED: 'on a public page',
  },
  de: {
    JOB_AD: 'in der Stellenanzeige',
    TEAM_PAGE: 'auf der Team-Seite',
    CAREER_PAGE: 'auf der Karriere-Seite',
    IMPRESSUM: 'im Impressum',
    USER_ADDED: 'auf einer öffentlichen Seite',
  },
};

/** The Art. 14 line: where their details came from, and that one reply stops further mail. */
export function sourceLine(target: DraftTarget, language: DraftLanguage): string {
  const day = target.readAt.toISOString().slice(0, 10);
  if (language === 'de') {
    const what = target.hasEmail ? 'Ihren Namen und Ihre E-Mail-Adresse' : 'Ihren Namen';
    return `Woher ich Ihre Daten habe: ${what} habe ich ${WHERE.de[target.source]} gefunden (${target.sourceUrl}, gelesen am ${day}). Wenn Sie keine weiteren Nachrichten von mir möchten, antworten Sie einfach kurz, dann schreibe ich Ihnen nicht wieder.`;
  }
  const what = target.hasEmail ? 'your name and email address' : 'your name';
  return `Where I found your details: I found ${what} ${WHERE.en[target.source]} (${target.sourceUrl}, read ${day}). If you would rather not hear from me, just reply and I will not write again.`;
}

function aboutMe(me: MyFacts, language: DraftLanguage): string {
  const skills = listed(me.skills.slice(0, 3), language);
  if (language === 'de') {
    const years = me.yearsExperience ? ` mit ${me.yearsExperience} Jahren Erfahrung` : '';
    const who = me.headline ? `${me.headline}${years}` : `Fachkraft${years}`;
    return `Ich bin ${who}${skills ? ` und arbeite mit ${skills}` : ''}.`;
  }
  const years = me.yearsExperience ? ` with ${me.yearsExperience} years of experience` : '';
  const article = /^[aeiou]/i.test(me.headline) ? 'an' : 'a';
  const who = me.headline ? `${article} ${me.headline}${years}` : `someone${years}`;
  return `I am ${who}${skills ? `, working with ${skills}` : ''}.`;
}

/**
 * The draft without AI: a short, polite message about the advertised job, filled only from your
 * profile and Story Bank. It never invents a fact; a missing fact leaves its sentence out.
 */
export function templateDraft(me: MyFacts, target: DraftTarget, language: DraftLanguage): Draft {
  const title = plainTitle(target.jobTitle);
  const example = me.example.trim().replace(/\.$/, '');
  if (language === 'de') {
    const lines = [
      `Guten Tag ${target.contactName},`,
      '',
      `ich habe die Stelle „${title}“ bei ${target.company} gesehen. Sie werden ${WHERE.de[target.source]} genannt, deshalb schreibe ich Ihnen direkt.`,
      aboutMe(me, 'de'),
      ...(example ? [`Ein Ergebnis, auf das ich stolz bin: ${example}.`] : []),
      '',
      'Hätten Sie 15 Minuten für ein kurzes Gespräch über die Stelle und das Team? Meine Unterlagen schicke ich Ihnen gern.',
      '',
      'Viele Grüße',
      me.name,
    ];
    return {
      subject: `${title} bei ${target.company}: ${me.name}`,
      body: lines.join('\n'),
      sourceLine: sourceLine(target, 'de'),
    };
  }
  const lines = [
    `Hello ${target.contactName},`,
    '',
    `I saw the ${title} role at ${target.company}. You are named ${WHERE.en[target.source]}, so I wanted to write to you directly.`,
    aboutMe(me, 'en'),
    ...(example ? [`One result I am proud of: ${example}.`] : []),
    '',
    'Would you have 15 minutes for a short call about the role and the team? I am happy to send my application.',
    '',
    'Best regards,',
    me.name,
  ];
  return {
    subject: `${title} at ${target.company}: ${me.name}`,
    body: lines.join('\n'),
    sourceLine: sourceLine(target, 'en'),
  };
}

/** Everything the AI may use, as numbered lines. The fact check compares against the same text. */
export function factsText(me: MyFacts, stories: string[], achievements: string[]): string[] {
  return [
    `Name: ${me.name}`,
    me.headline && `Headline: ${me.headline}`,
    me.yearsExperience ? `Years of experience: ${me.yearsExperience}` : '',
    me.skills.length ? `Skills: ${me.skills.join(', ')}` : '',
    ...achievements.map((a) => `Achievement: ${a}`),
    ...stories.map((s) => `Story: ${s}`),
  ].filter(Boolean);
}

/** The prompt for "Improve with my AI key". The app adds the Art. 14 line itself afterwards. */
export function improvePrompt(
  draft: Draft,
  facts: string[],
  target: DraftTarget,
  language: DraftLanguage,
): string {
  const lang = language === 'de' ? 'German (formal "Sie")' : 'English';
  return [
    `Improve this short email to ${target.contactName} about the advertised job "${target.jobTitle}" at ${target.company}.`,
    `Write in ${lang}, at most 150 words, warm and specific, no flattery.`,
    'Use ONLY the facts listed below about the sender. Do not add any number, skill, language level, employer, degree or result that is not in the facts. If a fact is missing, leave it out.',
    'Do not add a line about where the details came from; the app adds it.',
    'Answer with exactly this shape and nothing else:',
    'Subject: <one line>',
    '',
    '<the email body>',
    '',
    'FACTS:',
    ...facts.map((f) => `- ${f}`),
    '',
    'CURRENT DRAFT:',
    `Subject: ${draft.subject}`,
    '',
    draft.body,
  ].join('\n');
}

/** Reads "Subject: …" and the body from the AI's answer; null when it is not in that shape. */
export function readImproved(answer: string): { subject: string; body: string } | null {
  const text = answer.trim();
  const newline = text.indexOf('\n');
  const first = newline < 0 ? text : text.slice(0, newline);
  if (!/^subject\s*:/i.test(first) && !/^betreff\s*:/i.test(first)) return null;
  const subject = first.slice(first.indexOf(':') + 1).trim();
  const body = newline < 0 ? '' : text.slice(newline + 1).trim();
  if (!subject || !body) return null;
  return { subject, body };
}

/**
 * Drops every sentence the fact check flagged (a number, skill or language level that is not in
 * your facts), so an AI draft never claims more than you told us. Returns what was dropped.
 */
export function dropUnknownClaims(
  body: string,
  findings: FactFinding[],
): { body: string; removed: string[] } {
  if (findings.length === 0) return { body, removed: [] };
  const flagged = findings.map((f) => f.text.toLowerCase());
  const removed: string[] = [];
  const lines = body.split('\n').map((line) => {
    const sentences = line.split(/(?<=[.!?])\s+/);
    const kept = sentences.filter((sentence) => {
      const lower = sentence.toLowerCase();
      const bad = flagged.some((text) => lower.includes(text));
      if (bad) removed.push(sentence.trim());
      return !bad;
    });
    return kept.join(' ');
  });
  return {
    body: lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    removed,
  };
}
