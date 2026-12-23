'use client';

import type { Profile } from '@jobsearch/data';
import {
  addLines,
  bankLines,
  moveLine,
  numbersIn,
  pastedLines,
  setLine,
  toldByStory,
  useSetAchievements,
  useStories,
} from '@jobsearch/data';
import { BookOpen, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { inputClass } from '../../profile/components/Field';
import { GripIcon, PencilIcon, TickIcon, TrashIcon, XIcon } from './icons';
import { WithProfile } from './profileSection';
import { ICON_BUTTON } from './ui';

type Filter = 'all' | 'noNumber' | 'noStory';
const FILTERS: Filter[] = ['all', 'noNumber', 'noStory'];

/** At most this many skill chips on one fact. */
const MAX_CHIPS = 3;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Your profile skills that a line names, as whole words. */
export function skillsIn(line: string, skills: string[]): string[] {
  return skills
    .filter((skill) =>
      new RegExp(`(?<![\\p{L}\\p{N}])${escape(skill)}(?![\\p{L}\\p{N}+#])`, 'iu').test(line),
    )
    .slice(0, MAX_CHIPS);
}

/**
 * The Achievements bank tab: one true fact per row, with real numbers. The AI may use them in a
 * tailored resume, the fact check trusts them, and Job match offers them as bullets. Each change
 * saves at once (the bank is still one fact per line). "Make story" opens a Story bank draft.
 */
export function AchievementsTab({ onMakeStory }: { onMakeStory?: (line: string) => void } = {}) {
  return (
    <WithProfile>
      {(profile) => <AchievementList profile={profile} onMakeStory={onMakeStory} />}
    </WithProfile>
  );
}

function AchievementList({
  profile,
  onMakeStory,
}: {
  profile: Profile;
  onMakeStory?: ((line: string) => void) | undefined;
}) {
  const t = useTranslations('Profile.achievementList');
  const errorText = useErrorText();
  const save = useSetAchievements();
  const stories = useStories();
  const [bank, setBank] = useState(profile.achievements);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);

  const change = (next: string, before: string | null = null) => {
    setBank(next);
    setUndo(before);
    save.mutate({ profile, achievements: next });
  };

  const lines = bankLines(bank);
  const rows = lines.map((line, index) => ({
    line,
    index,
    numbers: numbersIn(line),
    story: toldByStory(line, stories.data ?? []),
  }));
  const counts = {
    all: rows.length,
    noNumber: rows.filter((r) => !r.numbers.length).length,
    noStory: rows.filter((r) => !r.story).length,
  };
  const shown = rows.filter((r) =>
    filter === 'noNumber' ? !r.numbers.length : filter === 'noStory' ? !r.story : true,
  );

  const add = (text: string) => {
    const next = addLines(bank, pastedLines(text));
    if (next !== bankLines(bank).join('\n')) change(next);
    setDraft('');
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= lines.length) return;
    change(moveLine(bank, from, to));
  };

  return (
    <section
      aria-labelledby="achievements-heading"
      className="space-y-3 rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="achievements-heading" className="text-lg font-semibold text-slate-900">
          {t('title')}
        </h2>
        <p className="text-sm text-slate-600">
          {t('counts', {
            count: counts.all,
            numbers: counts.all - counts.noNumber,
            stories: counts.all - counts.noStory,
          })}
        </p>
      </div>
      <p className="text-sm text-slate-600">{t('intro')}</p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          add(draft);
        }}
        className="flex items-center gap-2"
      >
        <input
          aria-label={t('add')}
          value={draft}
          maxLength={2000}
          placeholder={t('placeholder')}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text');
            // Many lines at once: each becomes a fact.
            if (text.includes('\n')) {
              event.preventDefault();
              add(text);
            }
          }}
          className={`${inputClass} flex-1`}
        />
        <Tip text={t('addTip')}>
          <button
            type="submit"
            aria-label={t('addButton')}
            disabled={!draft.trim()}
            className={`${ICON_BUTTON} bg-slate-900 text-amber-400 hover:bg-slate-700 disabled:opacity-40`}
          >
            <TickIcon />
          </button>
        </Tip>
      </form>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('filter')} className="flex flex-wrap gap-1.5">
            {FILTERS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(id);
                }}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${
                  filter === id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t(`filters.${id}`, { count: counts[id] })}
              </button>
            ))}
          </div>
          <span className="ml-auto text-xs text-slate-600">{t('pasteHint')}</span>
        </div>
      )}

      {rows.length === 0 && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">{t('empty')}</p>
      )}

      <ul className="space-y-1.5">
        {shown.map(({ line, index, numbers, story }) =>
          editing?.index === index ? (
            <li key={`${String(index)}-edit`}>
              <form
                aria-label={t('editFor', { line })}
                onSubmit={(event) => {
                  event.preventDefault();
                  change(setLine(bank, index, editing.text));
                  setEditing(null);
                }}
                className="flex items-center gap-2 rounded-md border border-amber-400 bg-amber-50 px-2 py-1.5"
              >
                <input
                  aria-label={t('editText')}
                  value={editing.text}
                  maxLength={2000}
                  onChange={(event) => {
                    setEditing({ index, text: event.target.value });
                  }}
                  className={`${inputClass} flex-1`}
                />
                <Tip text={t('saveTip')}>
                  <button
                    type="submit"
                    aria-label={t('saveEdit')}
                    className={`${ICON_BUTTON} bg-slate-900 text-amber-400 hover:bg-slate-700`}
                  >
                    <TickIcon />
                  </button>
                </Tip>
                <Tip text={t('cancel')}>
                  <button
                    type="button"
                    aria-label={t('cancel')}
                    onClick={() => {
                      setEditing(null);
                    }}
                    className={ICON_BUTTON}
                  >
                    <XIcon />
                  </button>
                </Tip>
              </form>
            </li>
          ) : (
            // Dragging is for the mouse; the grip button moves a row with the arrow keys.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
            <li
              key={`${String(index)}-${line}`}
              draggable
              onDragStart={() => {
                setDragged(index);
              }}
              onDragOver={(event) => {
                event.preventDefault();
              }}
              onDrop={() => {
                if (dragged !== null && dragged !== index) move(dragged, index);
                setDragged(null);
              }}
              className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 px-2 py-1.5 text-sm"
            >
              <Tip text={t('moveTip')}>
                <button
                  type="button"
                  aria-label={t('move', { line })}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                      event.preventDefault();
                      move(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                    }
                  }}
                  className={`${ICON_BUTTON} cursor-grab text-slate-400`}
                >
                  <GripIcon />
                </button>
              </Tip>
              <span className="min-w-0 flex-1 text-slate-900">
                {line}
                {skillsIn(line, profile.skills).map((skill) => (
                  <span
                    key={skill}
                    className="ml-1.5 rounded-full border border-amber-300 bg-amber-100 px-2 text-xs text-amber-900"
                  >
                    {skill}
                  </span>
                ))}
              </span>
              {numbers.length ? (
                <Tip text={t('numberTip')}>
                  <span className="rounded-full bg-slate-900 px-2 text-xs font-semibold text-amber-400">
                    {numbers.join(' · ')}
                  </span>
                </Tip>
              ) : (
                <Tip text={t('noNumberTip')}>
                  <span className="rounded-full border border-dashed border-red-400 px-2 text-xs text-red-700">
                    {t('noNumber')}
                  </span>
                </Tip>
              )}
              {story ? (
                <Tip text={t('storyTip')}>
                  <span className="rounded bg-slate-100 px-2 text-xs text-slate-700">
                    <Icon icon={Check} size="xs" inline />
                    {t('isStory')}
                  </span>
                </Tip>
              ) : (
                onMakeStory && (
                  <Tip text={t('makeStoryTip')}>
                    <button
                      type="button"
                      onClick={() => {
                        onMakeStory(line);
                      }}
                      className="rounded bg-amber-400 px-2 py-0.5 text-xs font-semibold text-slate-900 hover:bg-amber-300"
                    >
                      <Icon icon={BookOpen} size="xs" inline />
                      {t('makeStory')}
                    </button>
                  </Tip>
                )
              )}
              <Tip text={t('edit')}>
                <button
                  type="button"
                  aria-label={t('editFor', { line })}
                  onClick={() => {
                    setEditing({ index, text: line });
                  }}
                  className={ICON_BUTTON}
                >
                  <PencilIcon />
                </button>
              </Tip>
              <Tip text={t('delete')}>
                <button
                  type="button"
                  aria-label={t('deleteFor', { line })}
                  onClick={() => {
                    change(setLine(bank, index, ''), bank);
                  }}
                  className={`${ICON_BUTTON} hover:bg-red-50 hover:text-red-700`}
                >
                  <TrashIcon />
                </button>
              </Tip>
            </li>
          ),
        )}
      </ul>

      {undo !== null && (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-700">
          {t('removed')}
          <button
            type="button"
            onClick={() => {
              change(undo);
            }}
            className="font-medium text-slate-900 underline"
          >
            {t('undo')}
          </button>
        </p>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t('saveFailed', { error: errorText(save.error) })}
        </p>
      )}
    </section>
  );
}
