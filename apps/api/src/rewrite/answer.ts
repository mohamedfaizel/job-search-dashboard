import type { PromptInput } from '../insights/prompt';

/** Longest question the Answer box takes: one form question, not a whole form. */
export const MAX_QUESTION = 500;

/**
 * Which profile fact answers a form question, by its words (English and German). The value comes
 * straight from My profile, so these never cost an AI call.
 */
const FACT_WORDS: [label: string, words: RegExp][] = [
  ['Notice period / earliest start', /notice|earliest|start date|kündigung|eintritt|verfügbar/i],
  ['Salary expectation', /salary|pay|compensation|gehalt|vergütung/i],
  ['Work permit', /permit|visa|authori[sz]|sponsor|arbeitserlaubnis|aufenthalt/i],
  ['Relocation', /relocat|move to|umzug|umziehen/i],
  ['Years of experience', /years of experience|how many years|berufserfahrung|jahre erfahrung/i],
  ['Location', /where do you live|location|wohnort|based in/i],
];

/** The answer from your profile facts ("Notice period: 1 month"), or null. */
export function factAnswer(question: string, facts: string[]): string | null {
  for (const [label, words] of FACT_WORDS) {
    if (!words.test(question)) continue;
    const fact = facts.find((f) => f.startsWith(`${label}:`));
    if (fact) return fact.slice(label.length + 1).trim();
  }
  return null;
}

/** One short answer to one form question, from what you told us. */
export function buildAnswerPrompt(input: PromptInput, question: string): string {
  const facts = input.facts.length ? `\nMy application facts:\n${input.facts.join('\n')}` : '';
  const saved = input.savedAnswers.trim()
    ? `\nMy answers to earlier questions:\n${input.savedAnswers.trim()}`
    : '';
  const language = input.resumeLanguage === 'de' ? 'German' : 'English';
  return `Answer one question from the application form of ${input.title} at ${input.company}.

The question: ${question}

Rules:
- Reply with the answer only, ready to paste into the form: no greeting, no heading, no quotes.
- Short: one to four sentences, unless the question asks for more.
- Write in ${language}, in the first person, plain and confident.
- Use only facts from my resume, facts and earlier answers below. Never invent a number, a tool or an employer. If the answer needs a fact you do not have, write the answer with "(fill in)" where that fact goes.${facts}${saved}

My resume:
${input.resume.trim()}

The job ad:
${(input.description ?? '').trim() || '(no ad text)'}`;
}
