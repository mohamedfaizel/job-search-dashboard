import type { DraftId, DraftInput } from './recruiterDrafts';
import { CONNECT_LIMIT, listWords, recruiterDrafts } from './recruiterDrafts';

/** The words a template can hold; each is filled per job and person. */
export const TEMPLATE_PLACEHOLDERS = [
  'name',
  'title',
  'company',
  'myName',
  'myFirstName',
  'headline',
  'years',
  'skills',
  'achievement',
] as const;
export type TemplatePlaceholder = (typeof TEMPLATE_PLACEHOLDERS)[number];

/** The app's own wording, with placeholders: what the template boxes start with. */
export const DEFAULT_TEMPLATES: Record<'en' | 'de', Record<DraftId, string>> = {
  en: {
    connect:
      "Hi {name}, I'm {myFirstName}, {headline} with {years} years of experience in {skills}. I just saw the {title} role at {company} and would love to connect and learn more about the team. Thank you!",
    recruiter: `Hello {name},

I'm interested in the {title} role at {company}. I'm {headline}, working with {skills}. One result I'm proud of: {achievement}.

I'd be glad to send my resume or have a short call to see if I'm a good fit. Could you tell me more about the team and the next steps?

Best regards,
{myName}`,
    thanks: `Hello {name},

Thank you for taking the time to talk with me about the {title} role today. I enjoyed learning more about {company} and the team, and I'm even more excited about the role now.

If you need anything else from me, just let me know.

Best regards,
{myName}`,
  },
  de: {
    connect:
      'Hallo {name}, ich bin {myFirstName}, {headline} mit {years} Jahren Erfahrung in {skills}. Ich habe die Stelle als {title} bei {company} gesehen und würde mich gern vernetzen und mehr über das Team erfahren. Vielen Dank!',
    recruiter: `Guten Tag {name},

ich interessiere mich für die Stelle als {title} bei {company}. Ich arbeite als {headline}, unter anderem mit {skills}. Ein Ergebnis, auf das ich stolz bin: {achievement}.

Gern schicke ich Ihnen meinen Lebenslauf oder spreche kurz mit Ihnen darüber, ob ich gut zu der Stelle passe. Können Sie mir mehr über das Team und die nächsten Schritte sagen?

Mit freundlichen Grüßen
{myName}`,
    thanks: `Guten Tag {name},

vielen Dank für das Gespräch heute über die Stelle als {title}. Ich habe mich gefreut, mehr über {company} und das Team zu erfahren, und die Stelle reizt mich jetzt noch mehr.

Wenn Sie noch etwas von mir brauchen, melden Sie sich gern.

Mit freundlichen Grüßen
{myName}`,
  },
};

/** The values of the placeholders for one job and person. */
export function templateValues(input: DraftInput): Record<TemplatePlaceholder, string> {
  return {
    name: input.recipient.trim(),
    title: input.title,
    company: input.company,
    myName: input.fullName,
    myFirstName: input.firstName,
    headline: input.headline,
    years: input.yearsExperience ? String(input.yearsExperience) : '',
    skills: listWords(input.skills.slice(0, 3), input.language),
    achievement: input.achievement.replace(/\.$/, ''),
  };
}

/**
 * A template with its placeholders filled. An empty value leaves no gap behind: "Hi {name},"
 * with no name becomes "Hi,". Unknown words in braces stay as they are.
 */
export function fillTemplate(text: string, values: Record<TemplatePlaceholder, string>): string {
  return text
    .replaceAll(/\{(\w+)\}/g, (all, key: string) =>
      key in values ? values[key as TemplatePlaceholder] : all,
    )
    .replaceAll(/[ \t]{2,}/g, ' ')
    .replaceAll(/[ \t]+([,.!?:])/g, '$1')
    .replaceAll(/[ \t]+$/gm, '');
}

/**
 * The three drafts for one job and person: your own template where you saved one, else the
 * app's own wording. The connection note keeps to LinkedIn's limit.
 */
export function draftsFrom(
  input: DraftInput,
  templates: readonly { kind: string; language: string; body: string }[],
): Record<DraftId, string> {
  const language = input.language === 'de' ? 'de' : 'en';
  const own = recruiterDrafts(input);
  const values = templateValues(input);
  const out = { ...own };
  for (const kind of ['connect', 'recruiter', 'thanks'] as const) {
    const mine = templates.find((t) => t.kind === kind && t.language === language);
    if (mine?.body.trim()) out[kind] = fillTemplate(mine.body, values);
  }
  out.connect = out.connect.slice(0, CONNECT_LIMIT);
  return out;
}
