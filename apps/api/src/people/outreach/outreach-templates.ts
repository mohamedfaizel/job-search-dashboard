import type { OutreachChannel, OutreachPurpose } from '../../generated/prisma/client';
import type { Draft, DraftLanguage, DraftTarget, MyFacts } from '../outreach-draft';
import {
  aboutMe,
  followUpDraft,
  plainTitle,
  sourceLine,
  templateDraft,
  WHERE,
} from '../outreach-draft';
import { MAX_LINKEDIN_NOTE } from './outreach-rules';

/**
 * The message drafts without AI, one per kind (spec 5.1), in English or German (polite "Sie").
 * They use only your saved facts, the job and, for a referral, your own line on how you know
 * the person. A fact that is missing leaves its sentence out; nothing is ever made up.
 */

/** The longest a draft of each kind should be, in words (the LinkedIn note counts characters). */
export const MAX_WORDS: Record<OutreachPurpose, number> = {
  HIRING_MANAGER_INTRO: 150,
  RECRUITER_INTRO: 130,
  LINKEDIN_CONNECT: 40,
  LINKEDIN_MESSAGE: 120,
  REFERRAL_REQUEST: 130,
  APPLICATION_FOLLOW_UP: 100,
  INTERVIEW_THANK_YOU: 120,
};
/** A follow-up after no answer (step 1 or 2). */
export const MAX_FOLLOW_UP_WORDS = 80;

export interface TemplateInput {
  purpose: OutreachPurpose;
  channel: OutreachChannel;
  /** 0 is the first message; 1 and 2 are follow-ups. */
  step: number;
  /** Referrals: how you know them, in your own words (D8). */
  relationNote: string | null;
  /** The first message's subject, for "Re: …" on a follow-up. */
  firstSubject: string;
}

/**
 * The short source line that goes with a LinkedIn note (200 characters in all, D10): where we
 * found them and when. The full Art. 14 line is too long for a note.
 */
export function shortSourceLine(target: DraftTarget, language: DraftLanguage): string {
  const day = target.readAt.toISOString().slice(0, 10);
  return language === 'de'
    ? `(Gefunden ${WHERE.de[target.source]} von ${target.company}, ${day}.)`
    : `(Found ${WHERE.en[target.source]} of ${target.company}, ${day}.)`;
}

/**
 * The LinkedIn note: the longest of these that fits in 200 characters with its source line.
 * A long job title or company name makes the note shorter, never longer than LinkedIn allows.
 */
function connectNote(
  me: MyFacts,
  target: DraftTarget,
  language: DraftLanguage,
  line: string,
): string {
  const title = plainTitle(target.jobTitle);
  const room = MAX_LINKEDIN_NOTE - line.length - 1;
  const notes =
    language === 'de'
      ? [
          `Guten Tag ${target.contactName}, ich habe die Stelle „${title}“ bei ${target.company} gesehen und würde mich gern vernetzen. ${me.name}`,
          `Guten Tag ${target.contactName}, ich habe die Stelle „${title}“ gesehen und würde mich gern vernetzen. ${me.name}`,
          `Guten Tag ${target.contactName}, ich würde mich gern wegen Ihrer offenen Stelle vernetzen. ${me.name}`,
        ]
      : [
          `Hello ${target.contactName}, I saw the ${title} role at ${target.company} and would like to connect. ${me.name}`,
          `Hello ${target.contactName}, I saw the ${title} role and would like to connect. ${me.name}`,
          `Hello ${target.contactName}, I would like to connect about your open role. ${me.name}`,
        ];
  const fits = notes.find((note) => note.length <= room);
  return fits ?? (notes.at(-1) ?? '').slice(0, room);
}

/** Your own line, as one sentence ending with a full stop. */
function asSentence(text: string): string {
  const line = text.replaceAll(/\s+/g, ' ').trim();
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

type Lines = { de: string[]; en: string[] };

function build(
  lines: Lines,
  subject: { de: string; en: string },
  target: DraftTarget,
  language: DraftLanguage,
  channel: OutreachChannel,
): Draft {
  return {
    // A LinkedIn message has no subject.
    subject: channel === 'LINKEDIN' ? '' : subject[language],
    body: lines[language].join('\n'),
    sourceLine: sourceLine(target, language),
  };
}

const greet = (target: DraftTarget) => ({
  de: `Guten Tag ${target.contactName},`,
  en: `Hello ${target.contactName},`,
});
const signOff = (me: MyFacts) => ({ de: ['Viele Grüße', me.name], en: ['Best regards,', me.name] });

/** The draft for this kind, channel and step. */
export function purposeDraft(
  input: TemplateInput,
  me: MyFacts,
  target: DraftTarget,
  language: DraftLanguage,
): Draft {
  if (input.step > 0) {
    const draft = followUpDraft(me, target, language, input.step, input.firstSubject);
    return input.channel === 'LINKEDIN' ? { ...draft, subject: '' } : draft;
  }
  const title = plainTitle(target.jobTitle);
  const hello = greet(target);
  const bye = signOff(me);
  const about = { de: aboutMe(me, 'de'), en: aboutMe(me, 'en') };
  switch (input.purpose) {
    case 'HIRING_MANAGER_INTRO': {
      const draft = templateDraft(me, target, language);
      return input.channel === 'LINKEDIN' ? { ...draft, subject: '' } : draft;
    }
    case 'RECRUITER_INTRO':
      return build(
        {
          de: [
            hello.de,
            '',
            `ich interessiere mich sehr für die Stelle „${title}“ bei ${target.company}.`,
            about.de,
            '',
            'Könnten Sie mir kurz sagen, wie der Bewerbungsprozess abläuft und worauf das Team besonders Wert legt?',
            '',
            ...bye.de,
          ],
          en: [
            hello.en,
            '',
            `I am very interested in the ${title} role at ${target.company}.`,
            about.en,
            '',
            'Could you tell me briefly how the hiring process works and what matters most to the team?',
            '',
            ...bye.en,
          ],
        },
        { de: `Frage zur Stelle ${title}`, en: `Question about the ${title} role` },
        target,
        language,
        input.channel,
      );
    case 'LINKEDIN_CONNECT': {
      const line = shortSourceLine(target, language);
      return { subject: '', body: connectNote(me, target, language, line), sourceLine: line };
    }
    case 'LINKEDIN_MESSAGE':
      return build(
        {
          de: [
            hello.de,
            '',
            `danke für die Vernetzung. Ich habe die Stelle „${title}“ bei ${target.company} gesehen.`,
            about.de,
            'Hätten Sie Zeit für einen kurzen Austausch über das Team?',
            '',
            ...bye.de,
          ],
          en: [
            hello.en,
            '',
            `Thank you for connecting. I saw the ${title} role at ${target.company}.`,
            about.en,
            'Would you have time for a short chat about the team?',
            '',
            ...bye.en,
          ],
        },
        { de: '', en: '' },
        target,
        language,
        input.channel,
      );
    case 'REFERRAL_REQUEST': {
      const relation = asSentence(input.relationNote ?? '');
      return build(
        {
          de: [
            hello.de,
            '',
            relation,
            `${target.company} sucht gerade für die Stelle „${title}“, und ich möchte mich bewerben.`,
            about.de,
            '',
            'Wären Sie bereit, mich zu empfehlen, oder mir zu sagen, an wen ich mich am besten wende?',
            '',
            ...bye.de,
          ],
          en: [
            hello.en,
            '',
            relation,
            `${target.company} is hiring for the ${title} role, and I would like to apply.`,
            about.en,
            '',
            'Would you be open to referring me, or telling me who I should talk to?',
            '',
            ...bye.en,
          ],
        },
        { de: `Empfehlung für ${title}?`, en: `Referral for the ${title} role?` },
        target,
        language,
        input.channel,
      );
    }
    case 'APPLICATION_FOLLOW_UP':
      return build(
        {
          de: [
            hello.de,
            '',
            `ich habe mich vor Kurzem auf die Stelle „${title}“ bei ${target.company} beworben und bin weiterhin sehr interessiert.`,
            'Gibt es schon einen Zeitplan für die nächsten Schritte?',
            '',
            ...bye.de,
          ],
          en: [
            hello.en,
            '',
            `I recently applied for the ${title} role at ${target.company} and I am still very interested.`,
            'Is there a timeline for the next steps yet?',
            '',
            ...bye.en,
          ],
        },
        { de: `Meine Bewerbung: ${title}`, en: `My application: ${title}` },
        target,
        language,
        input.channel,
      );
    case 'INTERVIEW_THANK_YOU':
      return build(
        {
          de: [
            hello.de,
            '',
            `vielen Dank für das Gespräch über die Stelle „${title}“ bei ${target.company}.`,
            'Das Gespräch hat mein Interesse an der Stelle noch verstärkt.',
            'Wenn Sie noch etwas von mir brauchen, melden Sie sich gern.',
            '',
            ...bye.de,
          ],
          en: [
            hello.en,
            '',
            `Thank you for the interview about the ${title} role at ${target.company}.`,
            'Our conversation made me even more interested in the role.',
            'If you need anything else from me, please let me know.',
            '',
            ...bye.en,
          ],
        },
        { de: `Danke für das Gespräch: ${title}`, en: `Thank you: ${title} interview` },
        target,
        language,
        input.channel,
      );
  }
}
