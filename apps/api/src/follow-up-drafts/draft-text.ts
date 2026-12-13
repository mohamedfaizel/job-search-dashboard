/** What a follow-up draft is written from. Only these facts: nothing about other people. */
export interface DraftFacts {
  title: string;
  company: string;
  /** The ad's language: "de" writes the draft in German. */
  language: string | null;
  /** When you applied (moved the job to Applied). */
  appliedAt: Date;
  /** Your name, for the signature. */
  name: string;
}

export interface DraftText {
  subject: string;
  body: string;
}

const MAX_BODY = 2000;

function dateText(date: Date, german: boolean): string {
  return date.toLocaleDateString(german ? 'de-DE' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** The subject line: the same with or without AI, so it is always clear and short. */
export function draftSubject(facts: DraftFacts): string {
  return facts.language === 'de'
    ? `Nachfrage zu meiner Bewerbung als ${facts.title}`
    : `Following up on my application: ${facts.title}`;
}

/** The free fixed draft, used when you have no AI key or the AI fails. */
export function templateDraft(facts: DraftFacts): DraftText {
  const german = facts.language === 'de';
  const date = dateText(facts.appliedAt, german);
  const sign = facts.name.trim();
  const body = german
    ? `Sehr geehrte Damen und Herren,

am ${date} habe ich mich bei ${facts.company} als ${facts.title} beworben. Ich interessiere mich weiterhin sehr für die Stelle und würde mich über eine kurze Rückmeldung zum aktuellen Stand freuen.

Wenn Sie noch Unterlagen von mir brauchen, sende ich sie gern.

Mit freundlichen Grüßen${sign ? `\n${sign}` : ''}`
    : `Dear Hiring Team,

I applied for the ${facts.title} position at ${facts.company} on ${date}. I am still very interested in the role and would be glad to hear about the next steps.

Please let me know if you need anything else from me.

Kind regards${sign ? `\n${sign}` : ''}`;
  return { subject: draftSubject(facts), body };
}

/** The prompt for your own AI key: a short, polite text from the facts above only. */
export function draftPrompt(facts: DraftFacts): string {
  const german = facts.language === 'de';
  return `Write a short, polite follow-up email about a job application.

Facts (use only these, never invent anything else):
- Job: ${facts.title}
- Company: ${facts.company}
- I applied on: ${dateText(facts.appliedAt, german)}
- My name: ${facts.name.trim() || '(leave the signature without a name)'}

Rules:
- ${german ? 'Write in German, in the polite "Sie" form.' : 'Write in English.'}
- At most 110 words. Warm and confident, not pushy.
- Say I am still interested and ask about the next steps.
- No subject line, no placeholders in brackets, no promises, no new facts about me.
- Reply with the email text only.`;
}

/**
 * The AI's answer as a draft body, or null when it is not usable (empty, or it left a
 * placeholder like "[Name]" in it): then the fixed draft is used instead.
 */
export function cleanAiBody(text: string): string | null {
  const body = text
    .trim()
    .replace(/^(subject|betreff):.*\n+/i, '')
    .trim();
  if (body.length < 40 || /\[[^\]]{1,40}\]/.test(body)) return null;
  return body.slice(0, MAX_BODY);
}
