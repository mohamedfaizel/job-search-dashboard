'use client';

import type { VideoGuide } from '@jobsearch/data';
import { useVideoGuides, videoEmbedUrl } from '@jobsearch/data';
import { ChevronDown, ChevronUp, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { Tip } from '../../components/Tip';
import { WRAP } from './SiteChrome';

/** How many videos show before "Show all". */
export const FIRST_VIDEOS = 3;

/**
 * One numbered video card. Until you click it, it is only a drawn card: nothing loads from
 * YouTube. A click swaps it for the YouTube player (youtube-nocookie), which starts at once.
 */
function VideoCard({ video, number }: { video: VideoGuide; number: number }) {
  const t = useTranslations('Site.videos');
  const [playing, setPlaying] = useState(false);
  return (
    <li className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {playing ? (
        <iframe
          src={videoEmbedUrl(video.youtubeId)}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="block aspect-video w-full bg-black"
        />
      ) : (
        <button
          type="button"
          aria-label={t('play', { number, title: video.title })}
          onClick={() => {
            setPlaying(true);
          }}
          className="group relative block aspect-video w-full bg-gradient-to-br from-neutral-700 to-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400"
        >
          <span className="absolute top-2 left-2 flex h-7 w-7 items-center justify-center rounded-full bg-brand-400 text-xs font-black text-black">
            {number}
          </span>
          <span className="absolute inset-0 m-auto flex h-11 w-16 items-center justify-center rounded-xl bg-red-600 text-white group-hover:bg-red-500">
            <Icon icon={Play} />
          </span>
        </button>
      )}
      <div className="px-3 py-2.5">
        <p className="truncate font-bold text-slate-900">{video.title}</p>
        <p className="text-xs text-slate-600">{t('guide', { number })}</p>
      </div>
    </li>
  );
}

/**
 * "See how it works" on About us, right under the welcome: the YouTube guides admins added on
 * Admin › Videos, in their order and in the page's language. The first 3 show, the rest behind
 * "Show all". With no video, the section is not there at all.
 */
export function VideoGuides() {
  const t = useTranslations('Site.videos');
  const videos = useVideoGuides(useLocale());
  const [all, setAll] = useState(false);
  const list = videos.data ?? [];
  if (list.length === 0) return null;
  const shown = all ? list : list.slice(0, FIRST_VIDEOS);
  return (
    <section aria-labelledby="videos-title" className="py-14">
      <div className={WRAP}>
        <span className="inline-block rounded bg-brand-400 px-2 py-0.5 text-xs font-bold tracking-wide text-black uppercase">
          {t('tag')}
        </span>
        <h2
          id="videos-title"
          className="mt-3 text-3xl font-bold tracking-tight text-balance sm:text-4xl"
        >
          {t('title')}
        </h2>
        <p className="mt-2 mb-6 max-w-prose text-slate-600">{t('sub')}</p>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((video, i) => (
            <VideoCard key={video.id} video={video} number={i + 1} />
          ))}
        </ul>
        {list.length > FIRST_VIDEOS && (
          <div className="mt-5 text-center">
            <Tip text={all ? t('showFewerTip') : t('showAllTip')}>
              <button
                type="button"
                aria-expanded={all}
                onClick={() => {
                  setAll(!all);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-black bg-white px-4 py-2 text-sm font-bold hover:bg-slate-50"
              >
                {all ? t('showFewer') : t('showAll', { count: list.length })}
                <Icon icon={all ? ChevronUp : ChevronDown} size="xs" />
              </button>
            </Tip>
          </div>
        )}
      </div>
    </section>
  );
}
