'use client';

import type { Story, StoryDraft, StoryInput, StoryPart } from '@jobsearch/data';
import {
  lineKey,
  useDeleteStory,
  useDraftStory,
  useMe,
  useSaveStory,
  useStories,
  useStoryDrafts,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { PencilIcon, TickIcon, TrashIcon, XIcon } from '../../resume/components/icons';
import { ICON_BUTTON } from '../../resume/components/ui';
import { inputClass } from './Field';

/** The STAR parts, in order, and the optional reflection. */
const PARTS = ['situation', 'task', 'action', 'result', 'reflection'] as const;
type Part = (typeof PARTS)[number];

const EMPTY: StoryInput = {
  title: '',
  situation: '',
  task: '',
  action: '',
  result: '',
  reflection: '',
  tags: [],
};

/** "SQL, leadership , sql" → ["SQL", "leadership"]. */
export const splitTags = (text: string) => [
  ...new Map(
    text
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
      .map((tag) => [tag.toLowerCase(), tag]),
  ).values(),
];

/** Where the lines you dismissed (✕) are kept, per user, so a shared browser keeps them apart. */
export const dismissedKey = (userId: number) => `jobsearch.storyDismissed.u${String(userId)}`;

function readDismissed(key: string | null): string[] {
  if (!key) return [];
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** A draft as the form's starting story, with the parts still to fill. */
const fromDraft = (draft: StoryDraft): StoryInput => ({
  title: draft.title,
  situation: draft.situation,
  task: draft.task,
  action: draft.action,
  result: draft.result,
  reflection: draft.reflection,
  tags: draft.tags,
});

/**
 * My profile › Story bank: true stories for interviews, in STAR form (situation, task, action,
 * result). Interview prep gives Claude the ones that fit each job, for the behavioural answers,
 * and cover letters use the best ones. Suggested stories come from your achievements and resume:
 * ✓ opens one in the form (written by your AI when you have a key), ✕ hides it.
 * `startLine` (from Achievements › Make story) opens a draft for that line at once.
 */
export function StoryBank({
  startLine = null,
  onStarted,
}: {
  startLine?: string | null;
  onStarted?: () => void;
} = {}) {
  const t = useTranslations('Profile.stories');
  const errorText = useErrorText();
  const stories = useStories();
  const draft = useDraftStory();
  const [adding, setAdding] = useState(false);
  const [fromLine, setFromLine] = useState<StoryDraft | null>(null);

  const open = (line: string) => {
    setAdding(false);
    setFromLine(null);
    draft.mutate(line, { onSuccess: setFromLine });
  };
  useEffect(() => {
    if (!startLine) return;
    // The form opens when the draft is back; the line is then done.
    draft.mutate(startLine, { onSuccess: setFromLine });
    onStarted?.();
    // Only a new line from Achievements opens a draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLine]);

  return (
    <section
      aria-labelledby="stories-heading"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="stories-heading" className="text-lg font-semibold text-slate-900">
            {t('title')}
          </h2>
          <p className="text-sm text-slate-600">{t('intro')}</p>
        </div>
        {!adding && !fromLine && (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
            }}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
          >
            + {t('add')}
          </button>
        )}
      </div>
      {draft.isPending && (
        <p role="status" className="text-sm text-slate-600">
          {t('suggest.writing')}
        </p>
      )}
      {draft.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(draft.error)}
        </p>
      )}
      {fromLine && (
        <StoryForm
          key={fromLine.line}
          initial={fromDraft(fromLine)}
          missing={fromLine.missing}
          note={fromLine.ai ? t('suggest.aiNote') : t('suggest.freeNote')}
          onDone={() => {
            setFromLine(null);
          }}
        />
      )}
      {adding && (
        <StoryForm
          initial={EMPTY}
          onDone={() => {
            setAdding(false);
          }}
        />
      )}
      {!fromLine && !draft.isPending && <Suggestions onOpen={open} />}
      {stories.isPending && <p className="text-sm text-slate-600">{t('loading')}</p>}
      {stories.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(stories.error)}
        </p>
      )}
      {stories.data?.length === 0 && !adding && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">{t('empty')}</p>
      )}
      {stories.data && stories.data.length > 0 && (
        <ul className="space-y-3">
          {stories.data.map((story) => (
            <StoryRow key={story.id} story={story} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Story ideas from your achievements and resume, each with ✓ (open in the form) and ✕ (hide). */
function Suggestions({ onOpen }: { onOpen: (line: string) => void }) {
  const t = useTranslations('Profile.stories');
  const { data: me } = useMe();
  const key = me ? dismissedKey(me.id) : null;
  const [dismissed, setDismissed] = useState<string[]>(() => readDismissed(key));
  // The user loads after the first render: read their list then.
  const [readFor, setReadFor] = useState(key);
  if (readFor !== key) {
    setReadFor(key);
    setDismissed(readDismissed(key));
  }
  const drafts = useStoryDrafts(dismissed, Boolean(me));
  const hide = (line: string) => {
    const next = [...dismissed, lineKey(line)];
    setDismissed(next);
    try {
      if (key) localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Private windows can block storage; the line comes back next time.
    }
  };
  const list = drafts.data ?? [];
  if (!list.length) return null;
  return (
    <section
      aria-labelledby="story-ideas"
      className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/50 p-3"
    >
      <h3 id="story-ideas" className="flex flex-wrap items-baseline gap-2 text-sm font-semibold">
        {t('suggest.title', { count: list.length })}
        <span className="text-xs font-normal text-slate-600">{t('suggest.from')}</span>
      </h3>
      <ul className="divide-y divide-amber-200">
        {list.map((idea) => (
          <li key={idea.line} className="flex items-center gap-2 py-1.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">{idea.title}</p>
              <p className="mt-0.5 flex flex-wrap gap-1">
                {idea.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-amber-300 bg-amber-100 px-2 text-xs text-amber-900"
                  >
                    {tag}
                  </span>
                ))}
                {idea.missing.map((part) => (
                  <span
                    key={part}
                    className="rounded-full border border-dashed border-red-400 px-2 text-xs text-red-700"
                  >
                    {t('suggest.add', { part: t(`parts.${part}`) })}
                  </span>
                ))}
              </p>
            </div>
            <Tip text={t('suggest.useTip')}>
              <button
                type="button"
                aria-label={t('suggest.use', { title: idea.title })}
                onClick={() => {
                  onOpen(idea.line);
                }}
                className={`${ICON_BUTTON} bg-slate-900 text-amber-400 hover:bg-slate-700`}
              >
                <TickIcon />
              </button>
            </Tip>
            <Tip text={t('suggest.hideTip')}>
              <button
                type="button"
                aria-label={t('suggest.hide', { title: idea.title })}
                onClick={() => {
                  hide(idea.line);
                }}
                className={ICON_BUTTON}
              >
                <XIcon />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One story: its title and tags, the STAR parts when opened, and Edit / Delete. */
function StoryRow({ story }: { story: Story }) {
  const t = useTranslations('Profile.stories');
  const errorText = useErrorText();
  const remove = useDeleteStory();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);

  if (editing) {
    return (
      <li>
        <StoryForm
          initial={story}
          onDone={() => {
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="rounded-lg border border-slate-200 text-sm">
      <div className="flex items-start gap-2 px-3 py-2">
        <details className="group min-w-0 flex-1">
          <summary className="cursor-pointer list-none">
            <span className="font-medium text-slate-900">{story.title}</span>
            {story.tags.length > 0 && (
              <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                {story.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900"
                  >
                    {tag}
                  </span>
                ))}
              </span>
            )}
          </summary>
          <dl className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-[7rem_1fr]">
            {PARTS.filter((part) => story[part].trim()).map((part) => (
              <div key={part} className="contents">
                <dt className="font-medium text-slate-600">{t(`parts.${part}`)}</dt>
                <dd className="whitespace-pre-line text-slate-800">{story[part]}</dd>
              </div>
            ))}
          </dl>
        </details>
        {confirm ? (
          <span role="group" aria-label={t('deleteConfirm')} className="flex items-center gap-1">
            <span className="text-xs text-red-800">{t('deleteConfirm')}</span>
            <Tip text={t('deleteYesShort')}>
              <button
                type="button"
                aria-label={t('deleteYes', { title: story.title })}
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate(story.id);
                }}
                className={`${ICON_BUTTON} text-red-700 hover:bg-red-50 hover:text-red-800`}
              >
                <TickIcon />
              </button>
            </Tip>
            <Tip text={t('cancel')}>
              <button
                type="button"
                aria-label={t('cancel')}
                onClick={() => {
                  setConfirm(false);
                }}
                className={ICON_BUTTON}
              >
                <XIcon />
              </button>
            </Tip>
          </span>
        ) : (
          <span className="flex items-center gap-1">
            <Tip text={t('edit')}>
              <button
                type="button"
                aria-label={t('editFor', { title: story.title })}
                onClick={() => {
                  setEditing(true);
                }}
                className={ICON_BUTTON}
              >
                <PencilIcon />
              </button>
            </Tip>
            <Tip text={t('delete')}>
              <button
                type="button"
                aria-label={t('deleteFor', { title: story.title })}
                onClick={() => {
                  setConfirm(true);
                }}
                className={`${ICON_BUTTON} hover:bg-red-50 hover:text-red-700`}
              >
                <TrashIcon />
              </button>
            </Tip>
          </span>
        )}
      </div>
      {remove.isError && (
        <p role="alert" className="px-3 pb-2 text-xs text-red-700">
          {errorText(remove.error)}
        </p>
      )}
    </li>
  );
}

/** Adds a story, or changes one: a title, the four STAR parts, a reflection and tags. */
function StoryForm({
  initial,
  onDone,
  missing = [],
  note,
}: {
  initial: StoryInput;
  onDone: () => void;
  /** Parts the draft could not fill from your own text: marked red until you write them. */
  missing?: StoryPart[];
  /** Where a draft came from, shown on top. */
  note?: string;
}) {
  const t = useTranslations('Profile.stories');
  const errorText = useErrorText();
  const save = useSaveStory();
  const id = useId();
  const [story, setStory] = useState<StoryInput>(initial);
  const [tags, setTags] = useState(initial.tags.join(', '));
  const set = (part: Part | 'title', value: string) => {
    setStory((was) => ({ ...was, [part]: value }));
  };

  return (
    <form
      aria-label={initial.id ? t('editFor', { title: initial.title }) : t('add')}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ ...story, tags: splitTags(tags) }, { onSuccess: onDone });
      }}
      className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/40 p-3"
    >
      {note && <p className="text-sm text-slate-700">{note}</p>}
      <label className="block space-y-1 text-sm">
        <span className="font-medium text-slate-700">{t('storyTitle')}</span>
        <input
          required
          maxLength={120}
          value={story.title}
          placeholder={t('titleExample')}
          onChange={(event) => {
            set('title', event.target.value);
          }}
          className={inputClass}
        />
      </label>
      {PARTS.map((part) => {
        // Red until you write it: the draft found nothing true for this part.
        const ask = part !== 'reflection' && missing.includes(part) && !story[part].trim();
        return (
          <label key={part} className="block space-y-1 text-sm">
            <span className="font-medium text-slate-700">
              {t(`parts.${part}`)}
              {ask && (
                <span className="ml-2 rounded-full border border-dashed border-red-400 px-2 text-xs font-normal text-red-700">
                  {t('suggest.pleaseAdd')}
                </span>
              )}
              <span className={`ml-2 font-normal ${ask ? 'text-red-700' : 'text-slate-600'}`}>
                {t(`hints.${part}`)}
              </span>
            </span>
            <textarea
              rows={2}
              maxLength={2000}
              value={story[part]}
              aria-invalid={ask || undefined}
              onChange={(event) => {
                set(part, event.target.value);
              }}
              className={`${inputClass} ${ask ? 'border-red-400' : ''}`}
            />
          </label>
        );
      })}
      <label className="block space-y-1 text-sm" htmlFor={`${id}-tags`}>
        <span className="font-medium text-slate-700">{t('tags')}</span>
        <input
          id={`${id}-tags`}
          value={tags}
          placeholder={t('tagsExample')}
          onChange={(event) => {
            setTags(event.target.value);
          }}
          className={inputClass}
        />
      </label>
      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(save.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {save.isPending ? t('saving') : t('save')}
        </button>
      </div>
    </form>
  );
}
