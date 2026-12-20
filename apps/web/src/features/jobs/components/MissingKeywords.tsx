import type { JobInsights } from '@jobsearch/data';
import { useSetHaveTerm } from '@jobsearch/data';
import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useToast } from '../../../components/Toasts';
import { bestSkillsLine, closeSpelling, placeFor, placesFor } from '../keywordPlace';
import type { KeywordPlace } from '../keywordPlace';
import {
  appendTerm,
  contentLines,
  KEYWORD_DRAG,
  linesWith,
  mentionsTerm,
  readLine,
  replaceLine,
  replaceWord,
  replaceWordInLine,
  rewordLine,
  skillsLines,
  splitLines,
  withKeyword,
} from '../replyEdit';
import { usePopupLayout } from './popupLayout';
import type { PointedLine, ReplyDraftState } from './ReplyPreview';

type Mode = 'suggest' | 'rewrite' | 'insert' | 'replace';
const MODES: Mode[] = ['suggest', 'rewrite', 'insert', 'replace'];

const CHOICE = 'h-7 rounded-lg border px-2.5 text-xs font-medium';
const APPLY =
  'h-8 rounded-lg bg-brand-600 px-3 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50';
const LINK = 'text-xs text-brand-700 hover:underline';

const short = (text: string) => (text.length > 70 ? `${text.slice(0, 67)}…` : text);

/** Picks a line of the resume, by its words. */
function LinePicker({
  label,
  text,
  value,
  onChange,
  only,
}: {
  label: string;
  text: string;
  value: number;
  onChange: (i: number) => void;
  /** Just these lines (default: every line with words). */
  only?: number[];
}) {
  const lines = splitLines(text);
  return (
    <label className="flex flex-col gap-1 text-xs text-slate-600">
      {label}
      <select
        value={value}
        onChange={(e) => {
          onChange(Number(e.target.value));
        }}
        className="h-8 rounded-md border border-slate-300 bg-white px-1 text-xs text-slate-800"
      >
        {(only ?? contentLines(text)).map((i) => (
          <option key={i} value={i}>
            {short(readLine(lines[i] ?? '').text)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One way of working the keyword in, shown when its pill is picked. */
function Action({
  mode,
  term,
  related,
  resume,
  ad,
  start,
  onLine,
  onApply,
}: {
  mode: Mode;
  term: string;
  related: string | null;
  resume: string;
  /** The job ad's text, to find the Skills group the keyword suits. */
  ad: string;
  /** The line to start on: the one that fits the keyword best. */
  start: number;
  /** Tells which line is picked, so the preview can point at it. */
  onLine: (line: number) => void;
  onApply: (text: string) => void;
}) {
  const t = useTranslations('Jobs.keywordCards');
  const lines = splitLines(resume);
  const skills = skillsLines(resume);
  const [line, setLine] = useState(() =>
    mode === 'suggest'
      ? skills.includes(start)
        ? start
        : bestSkillsLine(resume, term, ad, related)
      : start,
  );
  const raw = lines[line] ?? '';
  const [words, setWords] = useState(() =>
    mode === 'insert' ? withKeyword(readLine(raw).text, term) : readLine(raw).text,
  );
  const [word, setWord] = useState(related ?? '');
  const [scope, setScope] = useState<'line' | 'all'>('line');
  const pick = (i: number) => {
    setLine(i);
    onLine(i);
    const text = readLine(lines[i] ?? '').text;
    if (mode === 'rewrite') setWords(text);
    if (mode === 'insert') setWords(withKeyword(text, term));
  };

  if (mode === 'suggest') {
    if (line < 0) return <p className="text-xs text-slate-600">{t('noSkills')}</p>;
    const after = appendTerm(raw, term);
    return (
      <div className="space-y-1.5 rounded-md bg-slate-50 p-2 text-xs">
        {skills.length > 1 ? (
          <LinePicker
            label={t('skillsGroup')}
            text={resume}
            value={line}
            onChange={pick}
            only={skills}
          />
        ) : (
          <p className="text-slate-600">{t('suggestIntro')}</p>
        )}
        <p className="text-slate-600 line-through">{readLine(raw).text}</p>
        <p className="text-slate-800">{readLine(after).text}</p>
        <button
          type="button"
          className={APPLY}
          onClick={() => {
            onApply(replaceLine(resume, line, after));
          }}
        >
          {t('apply')}
        </button>
      </div>
    );
  }

  if (mode === 'replace') {
    const withWord = linesWith(resume, word);
    const target = withWord.includes(line) ? line : (withWord[0] ?? -1);
    const all = replaceWord(resume, word, term);
    return (
      <div className="space-y-1.5 rounded-md bg-slate-50 p-2 text-xs">
        <label className="flex flex-wrap items-center gap-1.5 text-slate-600">
          {t('replaceLabel')}
          <input
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
            }}
            className="h-7 w-36 rounded-md border border-slate-300 bg-white px-1.5 text-slate-800"
          />
          {t('replaceWith', { term })}
        </label>
        {withWord.length === 0 ? (
          <p className="text-slate-600">{t('replaceFound', { count: 0 })}</p>
        ) : (
          <>
            <div role="radiogroup" aria-label={t('replaceWhere')} className="flex flex-wrap gap-3">
              {(['line', 'all'] as const).map((s) => (
                <label key={s} className="flex items-center gap-1 text-slate-700">
                  <input
                    type="radio"
                    name={`replace-${term}`}
                    checked={scope === s}
                    onChange={() => {
                      setScope(s);
                    }}
                  />
                  {s === 'line' ? t('replaceOnlyLine') : t('replaceAllLines', { count: all.lines })}
                </label>
              ))}
            </div>
            {scope === 'line' && (
              <LinePicker
                label={t('replaceInLine')}
                text={resume}
                value={target}
                onChange={pick}
                only={withWord}
              />
            )}
          </>
        )}
        <button
          type="button"
          className={APPLY}
          disabled={withWord.length === 0}
          onClick={() => {
            onApply(scope === 'line' ? replaceWordInLine(resume, target, word, term) : all.text);
          }}
        >
          {scope === 'line' ? t('replaceOne') : t('replaceAll')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 rounded-md bg-slate-50 p-2 text-xs">
      <LinePicker
        label={mode === 'rewrite' ? t('rewriteLine') : t('insertUnder')}
        text={resume}
        value={line}
        onChange={pick}
      />
      <textarea
        value={words}
        aria-label={mode === 'rewrite' ? t('rewriteBox') : t('insertBox')}
        rows={2}
        onChange={(e) => {
          setWords(e.target.value);
        }}
        className="w-full rounded-md border border-slate-300 bg-white p-1.5 text-xs text-slate-800"
      />
      {!mentionsTerm(words, term) && <p className="text-amber-800">{t('notInText', { term })}</p>}
      <button
        type="button"
        className={APPLY}
        disabled={!words.trim()}
        onClick={() => {
          onApply(replaceLine(resume, line, rewordLine(raw, words)));
        }}
      >
        {mode === 'rewrite' ? t('apply') : t('insert')}
      </button>
    </div>
  );
}

/** Up to 3 lines the keyword fits, best first: pick one to point at it and work it in there. */
function BestLines({
  places,
  current,
  resume,
  onPick,
}: {
  places: KeywordPlace[];
  current: number | null;
  resume: string;
  /** Picks the line and opens the editor on it. */
  onPick: (line: number) => void;
}) {
  const t = useTranslations('Jobs.keywordCards');
  const lines = splitLines(resume);
  if (places.length === 0) {
    return (
      <span className="order-last basis-full text-xs text-amber-800">{t('noSharedWords')}</span>
    );
  }
  const shown = places.find((p) => p.line === current) ?? places[0];
  return (
    <span className="order-last flex basis-full flex-wrap items-center gap-1.5 text-xs text-amber-800">
      <span role="group" aria-label={t('bestLines')} className="flex items-center gap-1">
        {t('bestLines')}
        {places.map((place, i) => (
          <Tip text={short(readLine(lines[place.line] ?? '').text)} key={place.line}>
            <button
              type="button"
              aria-pressed={place.line === current}
              aria-label={t('bestLineN', { n: i + 1 })}
              onClick={() => {
                onPick(place.line);
              }}
              className={`h-6 w-6 rounded-full text-xs font-semibold ring-1 ring-amber-300 ${
                place.line === current
                  ? 'bg-amber-500 text-white'
                  : 'bg-white text-amber-800 hover:bg-amber-50'
              }`}
            >
              {i + 1}
            </button>
          </Tip>
        ))}
      </span>
      {shown && shown.words.length > 0 && (
        <span className="basis-full">{t('sharedWords', { words: shown.words.join(', ') })}</span>
      )}
    </span>
  );
}

/** Copies the keyword, to type or paste it anywhere (Claude, the form, your notes). */
function CopyTerm({ term }: { term: string }) {
  const t = useTranslations('Jobs.keywordCards');
  const tReply = useTranslations('Jobs.reply');
  const toast = useToast();
  return (
    <Tip text={t('copyTerm', { term })}>
      <button
        type="button"
        aria-label={t('copyTerm', { term })}
        onClick={() => {
          navigator.clipboard.writeText(term).then(
            () => {
              toast(t('copied', { term }), { tone: 'info' });
            },
            () => {
              toast(tReply('copyBlocked'));
            },
          );
        }}
        className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded align-middle text-slate-400 hover:bg-slate-100 hover:text-slate-800"
      >
        <Icon icon={Copy} size="xs" />
      </button>
    </Tip>
  );
}

/** The keywords the saved resume still leaves out, each once: the cards Missing keywords shows. */
export function missingTerms(insights: JobInsights): string[] {
  const jobResume = insights.jobResume;
  if (!jobResume) return [];
  const seen = new Set<string>();
  return [...jobResume.stillMissing, ...jobResume.aiMissing].filter((term) => {
    const key = term.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Keywords of the ad (and Resume-Matcher's list) the resume Claude wrote still leaves out. Each
 * card works one in, right in the preview: add it to Skills, rewrite a line, insert a new line or
 * replace a word; or skip it. The bar counts how many of the job's terms the draft now covers.
 * Nothing is saved until you press Save changes in the preview.
 */
export function MissingKeywords({
  insights,
  state,
  onPoint,
}: {
  insights: JobInsights;
  state: ReplyDraftState;
  /** Points the preview at the resume line the picked keyword fits best (null: none). */
  onPoint?: (pointed: PointedLine | null) => void;
}) {
  const t = useTranslations('Jobs.keywordCards');
  const tToast = useTranslations('Jobs.toasts');
  const toast = useToast();
  const have = useSetHaveTerm();
  const jobResume = insights.jobResume;
  const [open, setOpen] = useState<{ term: string; mode: Mode } | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  // The keyword whose best line the preview points at, and the line you picked for it.
  const [focus, setFocus] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ term: string; line: number } | null>(null);
  const { adText } = usePopupLayout();

  const checks = [...insights.skills, ...insights.keywords];
  const known = new Map(checks.map((c) => [c.term.toLowerCase(), c]));
  const cards = missingTerms(insights);
  const all = [...new Set([...checks.map((c) => c.term), ...cards])];
  const resume = state.draft.resume;
  const covered = all.filter((term) => mentionsTerm(resume, term)).length;
  const relatedOf = (term: string) => known.get(term.toLowerCase())?.relatedTo ?? null;
  const placeOf = (term: string) => placeFor(resume, term, adText, relatedOf(term));

  // Where the focused keyword goes: the skills line for "Add to skills", the line you picked,
  // else the line that fits best. Nothing once it is in the resume.
  const focusMode = focus && open?.term === focus ? open.mode : null;
  const focusIn = focus !== null && mentionsTerm(resume, focus);
  const pointLine =
    focus === null || focusIn
      ? null
      : focusMode === 'suggest'
        ? picked?.term === focus && skillsLines(resume).includes(picked.line)
          ? picked.line
          : bestSkillsLine(resume, focus, adText, relatedOf(focus))
        : picked?.term === focus
          ? picked.line
          : placeOf(focus).line;
  const note = focus ? t('fitsHere', { term: focus }) : '';
  useEffect(() => {
    onPoint?.(pointLine !== null && pointLine >= 0 ? { line: pointLine, note } : null);
  }, [onPoint, pointLine, note]);

  if (!jobResume || cards.length === 0) return null;

  return (
    <section
      aria-label={t('title')}
      className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-[15px] font-semibold text-slate-900">{t('title')}</h3>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-800 ring-1 ring-emerald-200 ring-inset">
          {t('covered', { covered, total: all.length })}
        </span>
        <span
          aria-hidden="true"
          className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200"
        >
          <span
            className="block h-full rounded-full bg-emerald-500"
            style={{ width: `${String(all.length ? (covered / all.length) * 100 : 0)}%` }}
          />
        </span>
      </div>
      <p className="text-xs text-slate-600">{t('intro')}</p>
      <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
        {cards.map((term) => {
          const check = known.get(term.toLowerCase());
          const isIn = mentionsTerm(resume, term);
          const isSkipped = skipped.includes(term);
          const yours = Boolean(check && (check.youHave || check.inResume || check.relatedTo));
          const mode = open?.term === term ? open.mode : null;
          const close = isIn || isSkipped ? null : closeSpelling(resume, term);
          return (
            <li key={term} aria-label={term} className={mode ? 'bg-slate-50' : undefined}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                <span
                  className={`min-w-0 flex-1 text-sm ${isSkipped ? 'text-slate-400 line-through' : 'text-slate-900'}`}
                >
                  {isIn || isSkipped ? (
                    <b>{term}</b>
                  ) : (
                    <Tip text={t('showLine')}>
                      <button
                        type="button"
                        aria-pressed={focus === term}
                        draggable
                        onDragStart={(e) => {
                          // Drop it on a line of the resume preview to work it in there.
                          e.dataTransfer.setData(KEYWORD_DRAG, term);
                          e.dataTransfer.setData('text/plain', term);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => {
                          setFocus(focus === term ? null : term);
                        }}
                        className={`inline-flex cursor-grab items-center gap-1 rounded px-1 -mx-1 font-bold hover:bg-amber-50 active:cursor-grabbing ${
                          focus === term ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300' : ''
                        }`}
                      >
                        {/* The grip says it can be dragged onto a resume line. */}
                        <span aria-hidden="true" className="text-xs font-normal text-slate-400">
                          ⠿
                        </span>
                        {term}
                      </button>
                    </Tip>
                  )}
                  <CopyTerm term={term} />
                  {check?.relatedTo && !isIn && !isSkipped && (
                    <span className="ml-2 text-xs font-normal text-slate-600 no-underline">
                      {t('relatedTo', { term: check.relatedTo })}
                    </span>
                  )}
                </span>
                {isIn && (
                  <span className="text-xs text-emerald-700">
                    <Icon icon={Check} inline />
                    {t('added')}
                  </span>
                )}
                {focus === term && !isIn && !isSkipped && (
                  <BestLines
                    places={placesFor(resume, term, adText, relatedOf(term))}
                    current={pointLine}
                    resume={resume}
                    onPick={(line) => {
                      // One click: the editor opens on that line (Rewrite, or Insert if open).
                      setPicked({ term, line });
                      if (mode !== 'insert') setOpen({ term, mode: 'rewrite' });
                    }}
                  />
                )}
                {!isIn && !isSkipped && close && (
                  <span className="order-last basis-full text-xs text-slate-700">
                    {t('closeSpelling', { word: close })}{' '}
                    <button
                      type="button"
                      className={LINK}
                      onClick={() => {
                        state.change('resume', replaceWord(resume, close, term).text);
                        toast(tToast('keywordAdded', { term }), { tone: 'info' });
                      }}
                    >
                      {t('useSpelling', { term })}
                    </button>
                  </span>
                )}
                {isSkipped && (
                  <>
                    <span className="text-xs text-slate-600">{t('skipped')}</span>
                    <button
                      type="button"
                      className={LINK}
                      onClick={() => {
                        setSkipped((list) => list.filter((x) => x !== term));
                      }}
                    >
                      {t('unskip')}
                    </button>
                  </>
                )}
                {!isIn && !isSkipped && (
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label={t('ways', { term })}
                  >
                    {MODES.map((m) => (
                      <Tip text={t(`modes.${m}`)} key={m}>
                        <button
                          type="button"
                          aria-pressed={mode === m}
                          aria-label={t(`modes.${m}`)}
                          onClick={() => {
                            setOpen(mode === m ? null : { term, mode: m });
                            setFocus(term);
                            // A best line you picked for this keyword stays picked.
                            if (picked?.term !== term) setPicked(null);
                          }}
                          className={`${CHOICE} ${
                            mode === m
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {t(`short.${m}`)}
                        </button>
                      </Tip>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSkipped((list) => [...list, term]);
                        setOpen(null);
                      }}
                      className={`${CHOICE} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
                    >
                      {t('skip')}
                    </button>
                  </div>
                )}
              </div>
              {mode && !isIn && (
                <div className="space-y-2 px-3 pb-3">
                  {!yours && (
                    <p
                      role="note"
                      className="rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-800"
                    >
                      {t('factWarning', { term })}{' '}
                      {check && (
                        <button
                          type="button"
                          className="font-medium underline"
                          onClick={() => {
                            have.mutate({ jobId: insights.jobId, term, have: true });
                          }}
                        >
                          {t('iHaveIt')}
                        </button>
                      )}
                    </p>
                  )}
                  <Action
                    key={`${term}-${mode}-${String(picked?.term === term ? picked.line : '')}`}
                    mode={mode}
                    term={term}
                    related={close ?? check?.relatedTo ?? null}
                    resume={resume}
                    ad={adText}
                    start={picked?.term === term ? picked.line : placeOf(term).line}
                    onLine={(line) => {
                      setPicked({ term, line });
                    }}
                    onApply={(text) => {
                      state.change('resume', text);
                      setOpen(null);
                      setFocus(null);
                      setPicked(null);
                      toast(tToast('keywordAdded', { term }), { tone: 'info' });
                    }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
