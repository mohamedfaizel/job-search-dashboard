import { languageName } from '../profile/resumes';
import { letterStoriesPart } from '../stories/story-prompt';

export interface PromptInput {
  title: string;
  company: string;
  city: string | null;
  /**
   * The language to write in: "de" when the job needs German; else the ad's language when you
   * have a resume in it (so a French ad gets your French resume); else "en".
   */
  resumeLanguage: string;
  /** The German level the ad asks for, e.g. "B2". */
  germanLevel: string | null;
  /** Your languages with your real level, from My profile, e.g. "German A2". */
  languages: string[];
  missingSkills: string[];
  missingKeywords: string[];
  /** The language `resume` is written in (ISO 639-1), e.g. "de" for your German master resume. */
  resumeIn: string;
  /** Missing terms you said you have ("I have this"): Claude must put them in the resume. */
  mustAdd: string[];
  /** The Skills list on My profile: tools you have that may not be in the resume. */
  otherSkills: string[];
  resume: string;
  description: string | null;
  /** Your Application answers from My profile, e.g. "Notice period: 1 month". Empty ones left out. */
  facts: string[];
  /** Short answers you reuse on applications (free text from My profile). */
  savedAnswers: string;
  /** Your achievements bank from My profile: true facts with numbers, one per line. */
  achievements: string[];
  /** Your story bank, the stories that fit this job best, as prompt text (see storyText). */
  stories: string[];
  /**
   * Your best stories for this job (at most 3, each showing one of its skills) for the cover
   * letter. Empty when you turned stories off for this job.
   */
  letterStories?: string[];
  /** Your resume settings from My profile: page limit and whether to keep your sections. */
  settings: ResumeSettings;
}

export interface ResumeSettings {
  /** At most this many pages: 1, 2 or 3. */
  maxPages: number;
  /** Keep every section heading of your resume, in your order and with your names. */
  keepSections: boolean;
}

export const DEFAULT_RESUME_SETTINGS: ResumeSettings = { maxPages: 2, keepSections: false };

/** The lines of your achievements bank, without list marks or empty lines. */
export function achievementLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
}

/** Your achievements bank as a prompt part, or nothing when it is empty. */
export function achievementsPart(achievements: string[]): string {
  return achievements.length
    ? `\n\nMy achievements bank (true facts, with their real numbers). Use the ones that fit this job, in the right job of my resume, and never change a number:\n${list(achievements)}`
    : '';
}

/** The marker lines Claude is asked to put between the parts of its reply, in this order. */
/** How many of your saved answers go into a prompt (the newest). */
export const SAVED_ANSWERS_IN_PROMPT = 40;

// Small words that say nothing about a job, in English and German.
const COMMON = new Set(
  `about after also been before does from have here into just more most much only over same
  some such than that them then they this very were what when where which will with would
  your yours could should there their these those other each years year work works working
  job jobs role team teams company aber auch bitte dann dass denn diese dieser dies doch
  eine einen einem einer eines haben hast hier ihre ihren jahre jahren mehr noch oder schon
  sein seit sich sind sowie über unter vom von wenn werden wird wurde zum zur`.split(/\s+/),
);

/** The meaningful words of a text, roughly stemmed ("deployments" meets "deployment"). */
const wordsOf = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#]*/gu) ?? [])
      .filter((w) => w.length > 3 && !COMMON.has(w))
      .map((w) => (w.length > 5 ? w.replace(/(?:ing|ed|es|s|en|er|ung)$/u, '') : w)),
  );

/** The saved answers whose question or answer shares a word with the job ad. */
export function answersForJob<T extends { question: string; answer: string }>(
  bank: T[],
  ad: string,
): T[] {
  const adWords = wordsOf(ad);
  return bank.filter((item) =>
    [...wordsOf(`${item.question} ${item.answer}`)].some((w) => adWords.has(w)),
  );
}

/**
 * Your free-text answers (Profile > Applications) and your answers to Claude's earlier questions,
 * as one block, so Claude uses them instead of asking again. With the job ad, only the answers
 * that fit this job go in, so the prompt stays short.
 */
export function savedAnswersText(
  notes: string,
  bank: { question: string; answer: string }[],
  ad?: string,
): string {
  const answered = (ad === undefined ? bank : answersForJob(bank, ad))
    .filter((item) => item.question.trim() && item.answer.trim())
    .slice(0, SAVED_ANSWERS_IN_PROMPT)
    .map((item) => `- ${item.question.trim()}\n  ${item.answer.trim()}`);
  return [
    notes.trim(),
    answered.length ? `Questions I answered before:\n${answered.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const REPLY_PARTS = ['RESUME', 'COVER LETTER', 'FORM ANSWERS', 'CHECK'] as const;
export type ReplyPart = (typeof REPLY_PARTS)[number];
const marker = (part: ReplyPart) => `=== ${part} ===`;

const list = (items: string[]) =>
  items.length ? items.map((item) => `- ${item}`).join('\n') : '- (none)';

const TERM_RULES = `How to handle each skill or keyword:
1. Supported: my resume or my other skills show it. Use it, in the job ad's own words.
2. Related: it is closely tied to something I have done (same ecosystem, or the usual tool for it), for example Apollo with GraphQL, Next.js with React, Jest with unit testing, Kubernetes with Docker. Add it next to that experience, e.g. "GraphQL APIs with Apollo Client".
3. Keywords from the job ad (the ad's own phrases): use the ad's exact word where it means the same as what I really did, because ATS keyword matching is often literal (the ad says "reusable UI components" and I built reusable React components: write "reusable UI components with React"). Put them in the summary, the first bullet of each job and the skills, as normal words in real sentences. Never use a keyword only to raise a score, and never stuff, repeat or hide them.
   Spelling: write each keyword exactly as the ad spells it. When my resume has the same thing in another spelling or form (Javascript or JS for JavaScript, NodeJS for Node.js, CICD for CI/CD, React.js for React, a German or English form of the same word), change my word to the ad's spelling. A short form gets the ad's full form once, with the short form after it if the ad uses both: "Kubernetes (K8s)". Words that only look alike but mean something else (Java and JavaScript) are not the same keyword.
4. A skill with no connection to my experience: leave it out.
5. Only the job ad’s own skills may be added. A tool the ad does not ask for, and my resume and skills list do not show, must not appear in the new resume, however common it is (for example Kubernetes when the ad never names it).

Never invent employers, job titles, dates, degrees, certificates or numbers. Keep my real employers, titles and dates.
Interview test: I must be able to explain every line in an interview without saying "well, what I actually meant was...". Moving my most relevant work first and using the ad's words for the same thing is fine. Making adjacent work sound like the ad's exact task, or mixing study and job experience into one claim, is a stretch: list it under Stretches in the CHECK part.`;

/**
 * Writing rules from the best tailoring guides (ai-job-search's writing style guide): what makes a
 * resume read like a person wrote it, not a keyword machine.
 */
function writingRules(settings: ResumeSettings): string {
  return `How to write:
- Summary: 3 to 4 lines that say which role I am targeting and why I fit this one, with one or two proof points that match the ad's most important requirements. If the job is outside my usual field, open with the one sentence that connects my background to their problem. Never name the company or say that I am applying ("applying for the … role at …"): the summary is about what I bring.
- Bullets: start with a strong verb, show the result (numbers only when they are in my resume or achievements), vary how they start. One result per bullet, at most two lines: split a bullet that holds two results. ${settings.keepSections ? 'Keep every job and project of my resume, each with its most relevant bullets for this job.' : '4 to 5 bullets for my latest job, 2 to 3 for the one before, 1 to 2 for older ones.'} Keep my strongest numbers (team sizes, time saved, scale, money) when they fit the job, also from older jobs.
- Skills: 4 to 6 groups with bold labels; use the ad's own name for a group when it truly fits. List the skills this job asks for first. Leave out skills from my resume that the ad does not need, so the section stays short and every item is one I can talk about in an interview.
- Banned words and phrases: passionate, leverage, synergy, drive results, hit the ground running, team player, results-driven, dynamic, cutting-edge, I believe I would be a great fit. Show it with an example instead.
- No em dashes (—). Use commas or full stops.
- Active voice, confident, no apologising ("I think I could"). Plain words, short sentences.
- A degree or course I have not finished says so in its own entry: "In progress, expected MM/YYYY".
- No placeholders in the resume or cover letter: never write "(fill in)", "TBD", "[Company]" or similar. Leave out a detail you do not know (a school name, a start date) and ask me for it under Ask me in the CHECK part.`;
}

/**
 * The resume comes back in one Markdown shape, so the download can put it into the PDF
 * template you picked (apps/api/src/documents/resume-doc.ts reads it).
 */
const PAGE_WORDS: Record<number, string> = { 2: 'two', 3: 'three' };

function layout(settings: ResumeSettings): string {
  const pages =
    settings.maxPages === 1 ? 'one page' : `${PAGE_WORDS[settings.maxPages] ?? 'two'} pages`;
  const sections = settings.keepSections
    ? `Keep every section of my resume, with my own heading names and in my order (for example Key Highlights, Achievements, Core Competencies, Technical Skills), and every job with its projects: tailor what is inside each one, never drop a section. Write my extra sections as more "## Heading" sections, and a project inside a job as a "#### Project | Client" line before its bullets.`
    : 'Most relevant experience first.';
  return `Layout: ATS-friendly, one column. At most ${pages}; when it is too long, cut the lines least relevant to this job first, wherever they are. Use the room well: when the last page would be less than a third full, either add my strongest results that fit this job or tighten by a page. ${sections} Write the resume in Markdown in this shape (section headings in the resume's language), so my job tracker can put it into my PDF template:
# Full Name
Headline: the job title I am applying as
City, Country | phone | email | LinkedIn or website | work permit (only when my application facts give one, e.g. "EU Blue Card"; employers in Germany look for it)
## Summary
Two to four sentences.
## Skills
- **Group:** skill, skill, skill
## Experience
### Job title | Company
City | MM/YYYY - MM/YYYY
- What I did, with a result
## Education
### Degree | School
the year I finished (or MM/YYYY - MM/YYYY when my resume gives both)
## Languages
- Language: level
Dates: a plain hyphen (-) between start and end, never a long dash (– or —), and every job with both a start and an end ("today" for my current job): many ATS systems drop dates they cannot split.
My email and phone as plain text in the contact line, not only behind a link.
No tables, columns, icons or images, and no styling other than **bold**.`;
}

const CHECK_PART = `- Related: the terms you added under rule 2, each with the experience it is tied to.
- Placed: each skill or keyword I confirmed I have, and where it went (Replace, Restructure or Add).
- Skipped: the terms you left out, each with one line why.
- Changes: what your own review changed in the draft, one line each.
- Stretches: each line I might struggle to explain in an interview, with why, and ask me: keep, soften or drop?
- Ask me: details you left out because you did not know them (a school name, a date). Never ask what my application facts or saved answers already answer: use those answers.
Write "none" for Stretches or Ask me when there is nothing to ask.`;

/** The review Claude does on its own draft before replying, so one prompt is enough. */
const SELF_REVIEW = `1. Facts: every employer, title, date, degree, number and skill must be supported by my resume, my other skills or my achievements. Remove or rewrite anything that is not.
2. Skills: remove any skill that is not in my resume, my other skills or the job ad's list above.
3. Requirements: each must-have of the ad that my experience covers is shown in the resume.
4. Eye: the summary is specific to this role, the first lines show proof for the ad's top needs, and nothing is vague, repeated or a cliché.
5. Rules: the writing, keyword, layout, date, length and language rules above are followed.
6. Keywords, word by word: read the finished resume again, word by word, next to the ad.
   a. Spelling: any word that is a close spelling, short form or other form of an ad keyword (see rule 3) is changed to the ad's exact spelling.
   b. Place: for each keyword, find up to 3 lines that could hold it, ranked by how many words they share with the ad's sentence about it and whether the work is really the same. Use the best true one, and move the keyword there if it sits somewhere weaker.
   c. Missing: each keyword still missing that my resume truly supports goes into its best line. In the CHECK part, under Placed, name the line you chose for each one and, when the choice was close, the other 1 or 2 lines you considered.`;

/** The "I have this" terms, or nothing when there are none (so the prompt stays short). */
const mustAddPart = (terms: string[], resume = 'my resume') =>
  terms.length
    ? `\n\nSkills and keywords of the ad I confirm I really have, which ${resume} does not show yet. Each MUST be in the new resume at least once, in the ad's own words, placed in this order of preference:
1. Replace: a bullet already describes this work in vaguer words. Use the keyword there, keeping the meaning.
2. Restructure: no bullet matches, but one is close. Rewrite that bullet so the keyword fits naturally, without inventing tasks, projects or numbers.
3. Add: it fits no experience. Put it in the Skills section (or my competencies section, when I have one).
Never weaken a strong result to fit a keyword, and use each one only where it is true. In the CHECK part, under Placed, say where each went (Replace, Restructure or Add).
${list(terms)}`
    : '';

const languagesRule = (languages: string[]) =>
  languages.length
    ? `My languages, with my real levels. List them in a Languages section exactly like this, never higher:\n${list(languages)}`
    : 'Keep any language levels from my resume exactly as they are. Never raise them.';

const coverAndAnswers = (company: string) =>
  `- A cover letter for this job: 200 to 300 words, to the hiring team at ${company}. Three short paragraphs: why this role and this company, what I can do for them (two or three real examples from my resume as proof, looking forward, not repeating my resume), and a short confident close. Same honesty and writing rules as the resume, and no company facts you are not sure of. Start with the greeting and end with the sign-off and my name: my tracker adds my address, the date, the company and the subject line.
- Answers to the questions application forms usually ask, 1 to 3 sentences each: why ${company}, why I fit this role, why I am looking for a new job, salary expectation, notice period or earliest start, work permit, willingness to relocate. Take the facts from my list below and never change them. When a fact is missing, write "(fill in)".`;

/** Which language to write in, and whether my resume needs translating first. */
function writeInLine(input: PromptInput): string {
  const translate =
    input.resumeIn === input.resumeLanguage
      ? ''
      : ` My resume below is in ${languageName(input.resumeIn)}: translate it.`;
  if (input.resumeLanguage === 'de') {
    const level = input.germanLevel ? ` (${input.germanLevel})` : '';
    return translate
      ? `Write the whole resume in German: the job asks for German${level}. Translate my resume and use the job ad's own German words.`
      : `Write the whole resume in German: the job asks for German${level}. My resume below is already in German: keep its wording and use the job ad's own German words.`;
  }
  if (input.resumeLanguage !== 'en') {
    const name = languageName(input.resumeLanguage);
    return `Write the whole resume in ${name}: the job ad is in ${name}. My resume below is already in ${name}: keep its wording and use the job ad's own words.`;
  }
  return `Write the resume in English: the job doesn't ask for German.${translate}`;
}

/** Which parts of a kit Claude writes. Without the resume, your master resume is used as it is. */
export interface KitParts {
  resume: boolean;
  cover: boolean;
  answers: boolean;
}

export const ALL_KIT_PARTS: KitParts = { resume: true, cover: true, answers: true };

/** The check part when no resume is written: only what is left to ask. */
const CHECK_NO_RESUME = `- Stretches: each line I might struggle to explain in an interview, with why, and ask me: keep, soften or drop?
- Ask me: details you left out because you did not know them. Never ask what my application facts or saved answers already answer: use those answers.
Write "none" for Stretches or Ask me when there is nothing to ask.`;

/** The cover letter and form answers lines, for the parts that are asked for. */
function coverAndAnswersFor(company: string, parts: KitParts): string {
  const [cover, answers] = coverAndAnswers(company).split('\n');
  return [parts.cover ? cover : '', parts.answers ? answers : ''].filter(Boolean).join('\n');
}

/**
 * The Apply kit prompt in two parts. `fixed` is the same for every job written in one language
 * (the rules, your skills, achievements, facts and master resume), so with your Claude key a run
 * of several kits can keep it in Claude's prompt cache and pay about a tenth for it from the
 * second kit on. `job` is what changes: the job, what it misses, the ad and its answers.
 */
export function kitPromptParts(
  input: PromptInput,
  parts: KitParts = ALL_KIT_PARTS,
): { fixed: string; job: string } {
  const writeIn = writeInLine(input);
  const where = input.city ? ` in ${input.city}` : '';
  const resume = input.resume.trim()
    ? input.resume.trim()
    : '(I have not added my resume here yet. Ask me for it before you start.)';
  const sameLanguage = `in ${languageName(input.resumeLanguage)}`;
  const savedAnswers = input.savedAnswers.trim()
    ? `\n\nMy saved answers (reuse their wording where they fit):\n"""\n${input.savedAnswers.trim()}\n"""`
    : '';
  const others = coverAndAnswersFor(input.company, parts);
  const replyParts = (
    [
      ['RESUME', '(the resume)', parts.resume],
      ['COVER LETTER', '(the cover letter)', parts.cover],
      ['FORM ANSWERS', '(one "Question: answer" per line)', parts.answers],
    ] as const
  ).filter(([, , wanted]) => wanted);
  const format = `Reply in exactly this format, with these ${String(replyParts.length + 1)} marker lines in English as written, so my job tracker can split your reply:
${replyParts.map(([part, what]) => `${marker(part)}\n${what}`).join('\n')}
${marker('CHECK')}
${parts.resume ? CHECK_PART : CHECK_NO_RESUME}`;

  if (!parts.resume) {
    const what = [
      parts.cover ? 'a cover letter' : '',
      parts.answers ? 'the answers for the application form' : '',
    ]
      .filter(Boolean)
      .join(' and ');
    return {
      fixed: `Please write ${what} for the job at the end of this message. My resume below already fits it well: use it as it is and do not rewrite it.

Never invent employers, job titles, dates, degrees, certificates or numbers. Every claim must be supported by my resume, my other skills or my achievements.

Other skills I have (not all of them are in my resume):
${list(input.otherSkills)}${achievementsPart(input.achievements)}

${languagesRule(input.languages)}

My application facts:
${list(input.facts)}

My resume:
"""
${resume}
"""

${format}`,
      job: `=== THE JOB ===
Job: ${input.title} at ${input.company}${where}

The job ad:
"""
${input.description?.trim() || '(No description saved.)'}
"""${savedAnswers}${parts.cover ? letterStoriesPart(input.letterStories ?? []) : ''}

Write, ${sameLanguage}:
${others}`,
    };
  }

  const then = others ? `\n\nThen write, ${sameLanguage}:\n${others}` : '';
  const tasks = [
    parts.cover ? 'a cover letter' : '',
    parts.answers ? 'the answers for the application form' : '',
  ]
    .filter(Boolean)
    .join(' and ');
  return {
    fixed: `Please tailor my resume for the job at the end of this message${tasks ? `, then write ${tasks}` : ''}. Goal: a resume a hiring manager believes and an ATS reads correctly. Cover the job's must-have skills first, then use the ad's own words wherever they truly describe my work.

Other skills I have (not all of them are in my resume):
${list(input.otherSkills)}${achievementsPart(input.achievements)}

${TERM_RULES}

${writingRules(input.settings)}

${languagesRule(input.languages)}

${layout(input.settings)}

My application facts:
${list(input.facts)}

My current resume:
"""
${resume}
"""

Before you reply, review your own draft as the hiring manager for this job would, and fix what you find. Reply only with the fixed version:
${SELF_REVIEW}

${format}`,
    job: `=== THE JOB ===
Job: ${input.title} at ${input.company}${where}
${writeIn}

Skills the job asks for that my resume does not show yet:
${list(input.missingSkills)}

Keywords from the job ad that my resume does not use yet (use the ones that truly fit, as natural words, see rule 3):
${list(input.missingKeywords)}${mustAddPart(input.mustAdd)}

The job ad:
"""
${input.description?.trim() || '(No description saved.)'}
"""${savedAnswers}${parts.cover ? letterStoriesPart(input.letterStories ?? []) : ''}${then}`,
  };
}

/**
 * The Apply kit prompt: paste it into Claude (desktop or web) and one reply brings the resume
 * tailored to the job, a cover letter and answers to the usual form questions. Writing it there
 * uses your Claude subscription instead of API credits. Claude may add a term that is closely
 * related to your real experience (Apollo next to GraphQL), but never invents employers, titles,
 * dates or numbers, and lists what it added as related so you can check it. The reply comes back
 * between marker lines, so pasting it into the job splits it into its parts. The part that is the
 * same for every job comes first (see kitPromptParts).
 */
export function buildResumePrompt(input: PromptInput): string {
  const { fixed, job } = kitPromptParts(input);
  return `${fixed}\n\n${job}`;
}

/** What Claude wrote for a job, as saved: the draft the review prompt checks. */
export interface DraftReply {
  resume: string;
  coverLetter: string;
  formAnswers: string;
}

const REVIEW_CHECK = `- Changes: what you changed and why, one line each.
- Removed: claims you took out because my resume does not support them.
- Stretches: lines still worth a second look, with why, and ask me: keep, soften or drop?
- Missing: must-have requirements of the job my experience does not cover (do not fake them; tell me how to answer them in an interview).`;

/**
 * The review prompt: a second pass where Claude reads the draft as the hiring manager would,
 * checks every claim against your own resume, and returns the fixed documents in the same marker
 * format, so pasting the reply saves the improved version over the draft. Modelled on
 * ai-job-search's drafter-reviewer workflow.
 */
export function buildReviewPrompt(input: PromptInput, draft: DraftReply): string {
  const where = input.city ? ` in ${input.city}` : '';
  const language = languageName(input.resumeLanguage);
  const source = input.resume.trim() || '(I have not added my resume here yet.)';
  const part = (text: string) => text.trim() || '(empty)';
  return `Please review my application for ${input.title} at ${input.company}${where} as the hiring manager for this job would, then fix it.

Do these checks, in order:
1. Facts: compare every employer, title, date, degree, number and skill in the draft with my own resume, my other skills and my achievements below. Anything they do not support must go, or be rewritten to what they do support.
2. Requirements: list the job ad's must-have requirements and check each one is shown in the draft where my experience really covers it.
3. Hiring manager's eye: would you believe each line? Is the summary specific to this role? Do the first lines show proof for the ad's most important needs? Is anything vague, repeated, generic or a cliché?
4. Rules: check the draft follows every rule below (writing, keywords, layout, dates, length, languages). Fix whatever does not.

${TERM_RULES}

${writingRules(input.settings)}

${languagesRule(input.languages)}

${layout(input.settings)}

Keep everything in ${language}. Keep what is already good: change only what a check found.

My own resume (the source of truth for facts):
"""
${source}
"""

Other skills I have:
${list(input.otherSkills)}${achievementsPart(input.achievements)}

My application facts:
${list(input.facts)}

The job ad:
"""
${input.description?.trim() || '(No description saved.)'}
"""

THE DRAFT TO REVIEW

Resume:
"""
${part(draft.resume)}
"""

Cover letter:
"""
${part(draft.coverLetter)}
"""

Form answers:
"""
${part(draft.formAnswers)}
"""

Reply with the improved versions of all three in exactly this format, with these four marker lines in English as written, so my job tracker can save them over the draft:
${marker('RESUME')}
(the improved resume, complete)
${marker('COVER LETTER')}
(the improved cover letter, complete)
${marker('FORM ANSWERS')}
(one "Question: answer" per line)
${marker('CHECK')}
${REVIEW_CHECK}`;
}

const MARKER_LINE = /^[ \t#*_>]*=+\s*(RESUME|COVER LETTER|FORM ANSWERS|CHECK)\s*=+[ \t*_]*$/gim;

/**
 * Splits Claude's Apply kit reply at its marker lines. Text without markers is all resume, so a
 * plain resume can still be pasted. The CHECK part is kept to show you as notes.
 */
export function splitReply(
  text: string,
): Record<'resume' | 'coverLetter' | 'formAnswers' | 'check', string> {
  const found = [...text.matchAll(MARKER_LINE)];
  if (!found.some((m) => m[1]?.toUpperCase() === 'RESUME')) {
    return { resume: text.trim(), coverLetter: '', formAnswers: '', check: '' };
  }
  const parts: Partial<Record<ReplyPart, string>> = {};
  found.forEach((match, i) => {
    const part = match[1]?.toUpperCase() as ReplyPart;
    const start = match.index + match[0].length;
    const end = found[i + 1]?.index ?? text.length;
    parts[part] = text.slice(start, end).trim();
  });
  return {
    resume: parts.RESUME ?? '',
    coverLetter: parts['COVER LETTER'] ?? '',
    formAnswers: parts['FORM ANSWERS'] ?? '',
    check: parts.CHECK ?? '',
  };
}

/** Your Application answers as "Label: value" lines for the prompt. Empty answers are left out. */
export function applicationFacts(
  profile: {
    address: string;
    workPermit: string;
    noticePeriod: string;
    salaryExpectation: string;
    relocation: string;
    yearsExperience: number | null;
  } | null,
): string[] {
  if (!profile) return [];
  const facts: [string, string][] = [
    ['Location', profile.address],
    [
      'Years of experience',
      profile.yearsExperience === null ? '' : String(profile.yearsExperience),
    ],
    ['Work permit', profile.workPermit],
    ['Notice period / earliest start', profile.noticePeriod],
    ['Salary expectation', profile.salaryExpectation],
    ['Relocation', profile.relocation],
  ];
  return facts
    .filter(([, value]) => value.trim())
    .map(([label, value]) => `${label}: ${value.trim()}`);
}

/** At most this many jobs go into one queue prompt, so Claude's reply stays within one answer. */
export const QUEUE_PROMPT_MAX = 5;
// Long ads are cut, so five of them still fit in one prompt.
const QUEUE_AD_CHARS = 5000;

const jobMarker = (n: number, jobId: string) => `=== JOB ${String(n)}: ${jobId} ===`;

/**
 * One prompt for several queued jobs: your resume, rules and facts once, then each job with its
 * missing terms and ad. Claude replies with a JOB marker line before each job's usual four parts,
 * so the whole reply can be pasted back at once and saved to every job.
 */
export function buildQueuePrompt(jobs: (PromptInput & { jobId: string })[]): string {
  const [first] = jobs;
  if (!first) return '';
  const count = `${String(jobs.length)} job${jobs.length === 1 ? '' : 's'}`;
  // Each master resume once: jobs in German may start from your German one.
  const resumes = new Map<string, string>();
  for (const job of jobs) if (!resumes.has(job.resumeIn)) resumes.set(job.resumeIn, job.resume);
  const several = resumes.size > 1;
  const resumeBlocks = [...resumes]
    .map(([language, text]) => {
      const body = text.trim()
        ? text.trim()
        : '(I have not added my resume here yet. Ask me for it before you start.)';
      const label = several
        ? `My current resume in ${languageName(language)}:`
        : 'My current resume:';
      return `${label}\n"""\n${body}\n"""`;
    })
    .join('\n\n');
  const savedAnswers = first.savedAnswers.trim()
    ? `\n\nMy saved answers (reuse their wording where they fit):\n"""\n${first.savedAnswers.trim()}\n"""`
    : '';

  const jobBlocks = jobs
    .map((job, i) => {
      const where = job.city ? ` in ${job.city}` : '';
      const language =
        job.resumeLanguage === 'de'
          ? `Write everything for this job in German: it asks for German${job.germanLevel ? ` (${job.germanLevel})` : ''}. Use the ad's own German words.`
          : job.resumeLanguage === 'en'
            ? 'Write everything for this job in English.'
            : `Write everything for this job in ${languageName(job.resumeLanguage)}: the ad is in it.`;
      const start = several ? ` Start from my resume in ${languageName(job.resumeIn)}.` : '';
      const ad = job.description?.trim() || '(No description saved.)';
      return `--- JOB ${String(i + 1)} of ${String(jobs.length)}: ${job.title} at ${job.company}${where} (id ${job.jobId}) ---
${language}${start}

Skills it asks for that my resume does not show yet:
${list(job.missingSkills)}

Keywords from its ad that my resume does not use yet (use the ones that truly fit, as natural words, see rule 3):
${list(job.missingKeywords)}${mustAddPart(job.mustAdd)}

The job ad:
"""
${ad.length > QUEUE_AD_CHARS ? `${ad.slice(0, QUEUE_AD_CHARS)} […]` : ad}
"""${letterStoriesPart(job.letterStories ?? [])}`;
    })
    .join('\n\n');

  return `Please do this for each of the ${count} below: tailor my resume for the job, then write a cover letter and the answers for its application form. Goal for each job: a resume a hiring manager believes and an ATS reads correctly. Cover its must-have skills first, then use the ad's own words wherever they truly describe my work.

${TERM_RULES}

${writingRules(first.settings)}

${languagesRule(first.languages)}

${layout(first.settings)}

For each job, also write, in that job's language:
${coverAndAnswers('the company')}

${resumeBlocks}

Other skills I have (not all of them are in my resume):
${list(first.otherSkills)}${achievementsPart(first.achievements)}

My application facts:
${list(first.facts)}${savedAnswers}

THE JOBS

${jobBlocks}

Reply with every job in order, each in exactly this format, with the marker lines in English as written, so my job tracker can split your reply and save each job:
${jobMarker(1, first.jobId)}
${marker('RESUME')}
(the resume)
${marker('COVER LETTER')}
(the cover letter)
${marker('FORM ANSWERS')}
(one "Question: answer" per line)
${marker('CHECK')}
${CHECK_PART}

Then ${jobs.length > 1 ? `the same for the next job, starting with its own line "=== JOB 2: <its id> ===", and so on` : 'nothing else'}. If the reply gets too long, stop after a whole job and tell me which jobs are left, and I will ask you to continue.`;
}

const JOB_MARKER_LINE = /^[ \t#*_>]*=+\s*JOB\s+(\d+)\s*:\s*([^\s=]+)\s*=+[ \t*_]*$/gim;

/**
 * Splits a queue reply at its JOB marker lines into each job's reply, keyed by job id. A job
 * whose marker has a garbled id is matched by its number instead.
 */
export function splitQueueReply(text: string, jobIds: string[]): Map<string, string> {
  const found = [...text.matchAll(JOB_MARKER_LINE)];
  const replies = new Map<string, string>();
  found.forEach((match, i) => {
    const byId = jobIds.includes(match[2] ?? '') ? match[2] : undefined;
    const jobId = byId ?? jobIds[Number(match[1]) - 1];
    const start = match.index + match[0].length;
    const end = found[i + 1]?.index ?? text.length;
    const part = text.slice(start, end).trim();
    if (jobId && part) replies.set(jobId, part);
  });
  return replies;
}
