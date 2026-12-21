'use client';

import type { VideoGuide, VideoLanguage } from '@jobsearch/data';
import {
  useAddVideoGuide,
  useAdminVideoGuides,
  useDeleteVideoGuide,
  useOrderVideoGuides,
  useUpdateVideoGuide,
  videoWatchUrl,
} from '@jobsearch/data';
import { Check, ExternalLink, Eye, EyeOff, GripVertical, Pencil, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DragEvent, KeyboardEvent } from 'react';
import { useState } from 'react';
import { TipButton, TipLink } from '@/components/TipButton';
import { useErrorText } from '@/i18n/useErrorText';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';

const LANGUAGES: readonly VideoLanguage[] = ['ALL', 'EN', 'DE'];
const FIELD =
  'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-brand-500';

/** Moves one id to another place in the list. */
export function moved(ids: number[], from: number, to: number): number[] {
  const next = [...ids];
  const [id] = next.splice(from, 1);
  if (id !== undefined) next.splice(to, 0, id);
  return next;
}

function LanguagePicker({
  value,
  onChange,
  label,
}: {
  value: VideoLanguage;
  onChange: (value: VideoLanguage) => void;
  label: string;
}) {
  const t = useTranslations('Admin.videos');
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => {
        onChange(event.target.value as VideoLanguage);
      }}
      className={FIELD}
    >
      {LANGUAGES.map((id) => (
        <option key={id} value={id}>
          {t(id)}
        </option>
      ))}
    </select>
  );
}

/** Paste a YouTube link, optionally a title and who sees it, then ✓. */
function AddForm({ onAdded }: { onAdded: (title: string) => void }) {
  const t = useTranslations('Admin.videos');
  const errorText = useErrorText();
  const add = useAddVideoGuide();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<VideoLanguage>('ALL');
  const clear = () => {
    setUrl('');
    setTitle('');
    add.reset();
  };
  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!url.trim()) return;
    add.mutate(
      { url: url.trim(), language, ...(title.trim() ? { title: title.trim() } : {}) },
      {
        onSuccess: (video) => {
          setUrl('');
          setTitle('');
          onAdded(video.title);
        },
      },
    );
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label={t('url')}
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
          }}
          placeholder={t('urlPlaceholder')}
          className={`${FIELD} min-w-56 flex-[2]`}
        />
        <input
          aria-label={t('title')}
          value={title}
          maxLength={120}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
          placeholder={t('titlePlaceholder')}
          className={`${FIELD} min-w-44 flex-[2]`}
        />
        <Tip text={t('language')}>
          <LanguagePicker value={language} onChange={setLanguage} label={t('language')} />
        </Tip>
        <Tip text={t('add')}>
          <button
            type="submit"
            disabled={!url.trim() || add.isPending}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-brand-400 text-black hover:bg-brand-300 disabled:opacity-50"
          >
            <Icon icon={Check} />
          </button>
        </Tip>
        <TipButton tip={t('clear')} tone="no" icon={X} onClick={clear} />
      </div>
      <p className="text-xs text-slate-600">{t('linkHint')}</p>
      {add.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(add.error)}
        </p>
      )}
    </form>
  );
}

/** One row: drag handle, number, title (click ✎ to change), language, show/hide, YouTube, ✕. */
function Row({
  video,
  index,
  dragging,
  onDragStart,
  onDrop,
  onMove,
  onDeleted,
}: {
  video: VideoGuide;
  index: number;
  dragging: boolean;
  onDragStart: () => void;
  onDrop: () => void;
  onMove: (by: number) => void;
  onDeleted: (title: string) => void;
}) {
  const t = useTranslations('Admin.videos');
  const update = useUpdateVideoGuide();
  const remove = useDeleteVideoGuide();
  const [editing, setEditing] = useState<string | null>(null);
  const onKey = (event: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 };
    const by = step[event.key];
    if (by === undefined) return;
    event.preventDefault();
    onMove(by);
  };
  const saveTitle = () => {
    if (editing?.trim()) update.mutate({ id: video.id, title: editing.trim() });
    setEditing(null);
  };
  return (
    // Dragging the row is the mouse way; the handle's ↑ ↓ keys are the keyboard way.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <li
      draggable
      onDragStart={onDragStart}
      onDragOver={(event: DragEvent) => {
        event.preventDefault();
      }}
      onDrop={onDrop}
      className={`flex flex-wrap items-center gap-2 px-3 py-2 sm:flex-nowrap ${dragging ? 'opacity-40' : ''} ${video.visible ? '' : 'bg-slate-50 text-slate-500'}`}
    >
      <Tip text={t('drag')}>
        <button
          type="button"
          onKeyDown={onKey}
          className="cursor-grab rounded p-1 text-slate-500 hover:bg-slate-100"
        >
          <Icon icon={GripVertical} />
        </button>
      </Tip>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black text-xs font-black text-brand-400">
        {index + 1}
      </span>
      {editing === null ? (
        <span className="min-w-0 flex-1">
          <b className="block truncate text-sm text-slate-900">{video.title}</b>
          <span className="text-xs text-slate-500">youtu.be/{video.youtubeId}</span>
        </span>
      ) : (
        <form
          className="flex min-w-0 flex-1 gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            saveTitle();
          }}
        >
          <input
            aria-label={t('title')}
            value={editing}
            maxLength={120}
            onChange={(event) => {
              setEditing(event.target.value);
            }}
            className={`${FIELD} min-w-0 flex-1`}
          />
          <TipButton tip={t('save')} tone="yes" icon={Check} onClick={saveTitle} />
          <TipButton
            tip={t('cancel')}
            tone="no"
            icon={X}
            onClick={() => {
              setEditing(null);
            }}
          />
        </form>
      )}
      {editing === null && (
        <TipButton
          tip={t('edit')}
          tone="plain"
          icon={Pencil}
          onClick={() => {
            setEditing(video.title);
          }}
        />
      )}
      <Tip text={t('language')}>
        <LanguagePicker
          value={video.language}
          label={`${t('language')}: ${video.title}`}
          onChange={(language) => {
            update.mutate({ id: video.id, language });
          }}
        />
      </Tip>
      <TipButton
        tip={video.visible ? t('show') : t('hidden')}
        tone="plain"
        icon={video.visible ? Eye : EyeOff}
        onClick={() => {
          update.mutate({ id: video.id, visible: !video.visible });
        }}
      />
      <TipLink tip={t('open')} href={videoWatchUrl(video.youtubeId)}>
        <Icon icon={ExternalLink} />
      </TipLink>
      <TipButton
        tip={t('delete')}
        tone="no"
        icon={X}
        disabled={remove.isPending}
        onClick={() => {
          remove.mutate(video.id, {
            onSuccess: () => {
              onDeleted(video.title);
            },
          });
        }}
      />
    </li>
  );
}

/**
 * Admin › Videos: the YouTube guides for "See how it works" on About us. Admins paste a link
 * (the title comes from YouTube), pick who sees it, and drag rows to change the order. The eye
 * hides a video without deleting it.
 */
export function VideosPanel() {
  const t = useTranslations('Admin.videos');
  const errorText = useErrorText();
  const videos = useAdminVideoGuides();
  const order = useOrderVideoGuides();
  const [from, setFrom] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const list = videos.data ?? [];
  const ids = list.map((v) => v.id);
  const move = (at: number, to: number) => {
    if (to < 0 || to >= ids.length || to === at) return;
    order.mutate(moved(ids, at, to));
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">{t('intro')}</p>
      <AddForm
        onAdded={(title) => {
          setNote(t('added', { title }));
        }}
      />
      <p aria-live="polite" className="text-sm text-emerald-700">
        {note}
      </p>
      {videos.isPending ? (
        <p className="text-sm text-slate-600">{t('loading')}</p>
      ) : videos.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {errorText(videos.error)}
        </p>
      ) : list.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          {t('empty')}
        </p>
      ) : (
        <ul
          aria-label={t('list')}
          className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white"
        >
          {list.map((video, index) => (
            <Row
              key={video.id}
              video={video}
              index={index}
              dragging={from === index}
              onDragStart={() => {
                setFrom(index);
              }}
              onDrop={() => {
                if (from !== null) move(from, index);
                setFrom(null);
              }}
              onMove={(by) => {
                move(index, index + by);
              }}
              onDeleted={(title) => {
                setNote(t('deleted', { title }));
              }}
            />
          ))}
        </ul>
      )}
      {order.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(order.error)}
        </p>
      )}
    </div>
  );
}
