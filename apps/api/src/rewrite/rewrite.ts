import { factCheck, numbersIn } from '../insights/fact-check';
import type { PromptInput } from '../insights/prompt';
import { achievementsPart } from '../insights/prompt';
import { languageName } from '../profile/resumes';

/**
 * "Rewrite my resume": the AI does not write a new resume. It gets your master resume with
 * numbered lines and sends back only the lines it would change, so everything else stays word
 * for word. The app checks each change (no new numbers, levels or skills) and you keep or undo
 * each one.
 */

/** What one change does: a new wording, a move higher up, or a line left out. */
export type RewriteAction = 'REWORD' | 'MOVE' | 'CUT';

export interface RewriteChange {
  /** The line it changes, counted from 1 in the numbered resume. */
  line: number;
  action: RewriteAction;
  /** The line as it is in your master resume. */
  old: string;
  /** REWORD: the new wording. Empty for a move or a cut. */
  text: string;
  /** MOVE: the line it now goes before. */
  before: number | null;
  /** Why, in a few words, from the AI. */
  why: string;
  /** Your choice: kept (ticked) or not. A blocked change is never kept. */
  keep: boolean;
  /** Why the app stopped it, e.g. "Kubernetes is not in your resume or My skills". */
  blocked: string | null;
  /** You changed this line yourself, in the resume preview. Not in older saved rewrites. */
  mine?: boolean;
}

/** What is saved with the job: the resume the changes apply to, and the changes. */
export interface SavedRewrite {
  base: string;
  changes: RewriteChange[];
  /** Kit score of the master resume before any change, for "71% → 89%". */
  scoreBefore: number;
}

/** More changes than this are usually a new resume in disguise: the rest are dropped. */
export const MAX_CHANGES = 15;
/** Longest line the app takes: a resume line is short. */
export const MAX_LINE = 600;

/** The lines of a resume that hold text. Empty lines are kept apart, not numbered. */
export function resumeLines(text: string): string[] {
  return text.split(/\r?\n/);
}

/** "1| …" for every line, so the AI can say which line it changes. */
export function numbered(lines: string[]): string {
  return lines.map((line, i) => `${String(i + 1)}| ${line}`).join('\n');
}

const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

/** The prompt, the same for your AI key and for the copy-paste chat. */
export function buildRewritePrompt(input: PromptInput): string {
  const lines = resumeLines(input.resume);
  const language = languageName(input.resumeIn);
  const level = input.languages.length
    ? `\n- My languages and their real levels, never higher: ${input.languages.join(', ')}.`
    : '';
  const words = [...input.missingSkills, ...input.missingKeywords, ...input.mustAdd];
  const wordsPart = words.length
    ? `\n\nWords from the job ad that my resume does not use yet. Use one only where it is true for that line (it is in my resume, My skills or achievements):\n${list(words)}`
    : '';
  const skillsPart = input.otherSkills.length
    ? `\n\nMy skills (true; you may name them in a line where they fit):\n${list(input.otherSkills)}`
    : '';
  return `Rewrite my resume for this job: ${input.title} at ${input.company}.

Do NOT write a new resume. Change only the lines that make it fit this job better, and keep every other line exactly as it is. Fewer, better changes beat many small ones: at most ${String(MAX_CHANGES)}.

You may:
- reword a line, using the job ad's own words where they are true for me;
- move a bullet higher inside the same job, so the most relevant one comes first;
- cut a line that does not help for this job, only so the resume stays within ${String(input.settings.maxPages)} page${input.settings.maxPages === 1 ? '' : 's'}.

Never change: employers, job titles, dates, numbers, degrees, schools, languages and levels, names and contact details. Never add a tool, skill, number or fact that is not in my resume, My skills or achievements below.${level}
- Keep my voice and tense, and write in ${language}, like the resume.
- No em dashes (—). No words like passionate, leverage, synergy, results-driven.

Reply with JSON only, no other text, in this shape:
{"changes":[{"line":4,"do":"reword","text":"the new line","why":"a few words"},{"line":9,"do":"move","before":6,"why":"a few words"},{"line":12,"do":"cut","why":"a few words"}]}
Keep the Markdown marks of a line (#, -, **) as they are. "line" and "before" are the numbers in front of the lines below.${wordsPart}${skillsPart}${achievementsPart(input.achievements)}

The job ad:
${(input.description ?? '').trim() || '(no ad text)'}

My resume, with line numbers:
${numbered(lines)}`;
}

interface RawChange {
  line?: unknown;
  do?: unknown;
  text?: unknown;
  before?: unknown;
  why?: unknown;
}

/** The JSON object in a reply: as it is, in a ```json block, or between its first { and last }. */
function jsonIn(reply: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply)?.[1];
  const candidates = [reply.trim(), fenced?.trim() ?? ''];
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(reply.slice(start, end + 1));
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Not this one: try the next.
    }
  }
  return null;
}

const ACTIONS: Record<string, RewriteAction> = { reword: 'REWORD', move: 'MOVE', cut: 'CUT' };

/**
 * The changes in an AI reply, checked against the resume: a line number that is not there, an
 * empty or too long line, a second change to the same line, or more than MAX_CHANGES are left
 * out. Returns null when the reply has no changes list at all.
 */
export function parseChanges(reply: string, lines: string[]): RewriteChange[] | null {
  const json = jsonIn(reply);
  const raw = json && typeof json === 'object' && 'changes' in json ? json.changes : null;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<number>();
  const changes: RewriteChange[] = [];
  const valid = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= lines.length;
  for (const item of raw as RawChange[]) {
    if (changes.length >= MAX_CHANGES) break;
    const action = typeof item.do === 'string' ? ACTIONS[item.do.toLowerCase()] : undefined;
    if (!action || !valid(item.line) || seen.has(item.line)) continue;
    const old = lines[item.line - 1] ?? '';
    if (!old.trim()) continue;
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    if (action === 'REWORD' && (!text || text.length > MAX_LINE || text === old.trim())) continue;
    if (action === 'MOVE' && (!valid(item.before) || item.before === item.line)) continue;
    seen.add(item.line);
    changes.push({
      line: item.line,
      action,
      old,
      text: action === 'REWORD' ? text : '',
      before: action === 'MOVE' ? (item.before as number) : null,
      why: typeof item.why === 'string' ? item.why.trim().slice(0, 200) : '',
      keep: true,
      blocked: null,
    });
  }
  return changes;
}

/** Everything the app knows about you, for the fact check of each new line. */
export interface FactSources {
  sources: string[];
  jobSkills: string[];
}

const LEVEL = /(?<![\p{L}\p{N}])[ABC][12](?![\p{L}\p{N}])/gu;

/**
 * Why the app stops a new wording, or null when it may stay. A number or language level that the
 * old line did not have is never allowed (dates, years and levels are locked), and every skill it
 * names must be in what you told us.
 */
export function blockReason(
  change: RewriteChange,
  facts: FactSources,
  heading = '',
): string | null {
  if (change.action !== 'REWORD') return null;
  const oldNumbers = new Set(numbersIn(change.old).map((n) => n.key));
  const added = numbersIn(change.text).find((n) => !oldNumbers.has(n.key));
  if (added) return `"${added.raw}" is not in this line of your resume`;
  const oldLevels = new Set(change.old.match(LEVEL) ?? []);
  const level = (change.text.match(LEVEL) ?? []).find((l) => !oldLevels.has(l));
  if (level) return `Language level "${level}" is not in this line of your resume`;
  // With its section heading, a new item in the Skills section is checked as a skill too.
  const skill = factCheck({
    resume: heading ? `${heading}\n${change.text}` : change.text,
    coverLetter: '',
    sources: [...facts.sources, change.old],
    jobSkills: facts.jobSkills,
  }).find((finding) => finding.kind === 'SKILL');
  return skill ? `"${skill.text}" is not in your resume or My skills` : null;
}

/** The Markdown heading ("## Skills") the line is under, or "" when there is none. */
export function headingOf(lines: string[], line: number): string {
  for (let i = line - 2; i >= 0; i--) {
    if (/^#{1,6}\s/.test(lines[i] ?? '')) return lines[i] ?? '';
  }
  return '';
}

/** Checks every change: a blocked one is shown, but never kept. */
export function checkChanges(
  changes: RewriteChange[],
  facts: FactSources,
  lines: string[] = [],
): RewriteChange[] {
  return changes.map((change) => {
    const blocked = blockReason(change, facts, headingOf(lines, change.line));
    return blocked ? { ...change, blocked, keep: false } : change;
  });
}

/** One line of the resume as it is saved for the job, for the preview. */
export interface PreviewLine {
  /** Its line in your master resume, counted from 1: the line a change or an edit names. */
  line: number;
  text: string;
  /** Reworded or moved by a kept change. */
  changed: boolean;
  /** You wrote it yourself. */
  mine: boolean;
}

/** Your master resume with the kept changes, line by line: new wording, moves, then cuts. */
export function previewLines(base: string, changes: RewriteChange[]): PreviewLine[] {
  const lines = resumeLines(base);
  const kept = changes.filter((c) => c.keep && !c.blocked);
  const byLine = new Map<number, RewriteChange>(kept.map((c) => [c.line, c]));
  const cut = new Set(kept.filter((c) => c.action === 'CUT').map((c) => c.line));
  // A moved line goes right before its target; lines moved before the same target keep their order.
  // A move to a line that is itself moved stays where it was, so no line gets lost. A move to a
  // cut line takes that line's place.
  const asked = kept.filter((c) => c.action === 'MOVE' && c.before !== null);
  const movingAway = new Set(asked.map((c) => c.line));
  const moves = asked.filter((c) => c.before !== null && !movingAway.has(c.before));
  const moved = new Set(moves.map((c) => c.line));
  const lineAt = (n: number, isMoved: boolean): PreviewLine => {
    const change = byLine.get(n);
    const reworded = change?.action === 'REWORD';
    return {
      line: n,
      text: reworded ? change.text : (lines[n - 1] ?? ''),
      changed: reworded || isMoved,
      mine: change?.mine === true,
    };
  };
  const out: PreviewLine[] = [];
  for (let n = 1; n <= lines.length; n++) {
    for (const move of moves) {
      if (move.before === n && !cut.has(move.line)) out.push(lineAt(move.line, true));
    }
    if (moved.has(n) || cut.has(n)) continue;
    out.push(lineAt(n, false));
  }
  return out;
}

/** Your master resume with the kept changes, as one text. */
export function applyChanges(base: string, changes: RewriteChange[]): string {
  return previewLines(base, changes)
    .map((line) => line.text)
    .join('\n');
}

/**
 * Your own wording for one line of the master resume. It replaces any change of that line and is
 * kept at once; it is not fact checked, because these are your words. Writing the master
 * resume's line again takes your change away. Returns null when the line is not there or empty.
 */
export function editLine(
  changes: RewriteChange[],
  lines: string[],
  line: number,
  text: string,
): RewriteChange[] | null {
  const old = lines[line - 1];
  if (old === undefined || !old.trim()) return null;
  const rest = changes.filter((c) => c.line !== line);
  if (text.trim() === old.trim()) return rest;
  const was = changes.find((c) => c.line === line);
  const mine: RewriteChange = {
    line,
    action: 'REWORD',
    old,
    text: text.trim(),
    before: null,
    why: was?.why ?? '',
    keep: true,
    blocked: null,
    mine: true,
  };
  return [...rest, mine].sort((a, b) => a.line - b.line);
}
