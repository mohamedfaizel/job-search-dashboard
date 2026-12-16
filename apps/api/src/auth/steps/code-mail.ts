import { CODE_MINUTES } from './codes';

/** The email with your code, in your language. Plain text, so every mail app shows it. */
export function codeMail(code: string, locale: string): { subject: string; body: string } {
  if (locale === 'de') {
    return {
      subject: `${code} ist dein Code für Job Search Hunter`,
      body: [
        `Dein Code: ${code}`,
        '',
        `Gib ihn in Job Search Hunter ein. Er gilt ${String(CODE_MINUTES)} Minuten.`,
        'Wenn du das nicht warst, ignoriere diese E-Mail. Ohne den Code kommt niemand in dein Konto.',
      ].join('\n'),
    };
  }
  return {
    subject: `${code} is your Job Search Hunter code`,
    body: [
      `Your code: ${code}`,
      '',
      `Type it into Job Search Hunter. It works for ${String(CODE_MINUTES)} minutes.`,
      "If this wasn't you, ignore this email. Nobody gets into your account without the code.",
    ].join('\n'),
  };
}
