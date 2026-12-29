import type { ApiKeyKind, ImportSource, KeyedBoard } from '@jobsearch/data';
import { KEY_GUIDE, useSetApiKeyPaused } from '@jobsearch/data';
import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { KeyCheckBox } from '../../../components/KeyCheckBox';
import { Tip } from '../../../components/Tip';
import { AdzunaKey, JSearchKey, TheJobsApiKey } from '../../settings/components/ApiKeys';

/** The key box of one board, the same one Settings › API keys shows. */
function KeyBox({ source }: { source: ImportSource }) {
  if (source === 'THEJOBSAPI') return <TheJobsApiKey saved={null} nested />;
  if (source === 'JSEARCH') return <JSearchKey saved={null} nested />;
  if (source === 'ADZUNA') return <AdzunaKey saved={null} nested />;
  // JobsPipe: check the token once and show its credits, without the Key pool box.
  return <KeyCheckBox kind="JOBHUNTER" name="JobsPipe" />;
}

/**
 * "Extend job search": the job boards that need your own key, one board per row, so each full
 * name fits even in the narrow side panel or on a phone. The boards that need no key always run,
 * so they are not shown. "+ Add key" opens the key box right under its board; once a key is
 * saved, Find jobs uses that board by itself, and its switch can pause it without deleting it.
 */
export function ExtendBoards({ boards }: { boards: readonly KeyedBoard[] }) {
  const t = useTranslations('Jobs.find');
  const names = useTranslations('Settings.keys.list.names');
  const pause = useSetApiKeyPaused();
  const [adding, setAdding] = useState<ImportSource | null>(null);
  const close = () => {
    setAdding(null);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-700">{t('extendIntro')}</p>
      {/* One column: the panel is narrow, so side-by-side cards cut the board names off. */}
      <ul className="space-y-2">
        {boards.map((board) => {
          const name = names(board.source);
          const on = !board.paused;
          const isOpen = adding === board.source && board.status === 'off';
          return (
            <li
              key={board.source}
              className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold break-words text-slate-900">
                    {name}
                  </span>
                  <span className="block text-xs break-words text-slate-500">
                    {t(`boards.${board.source}`)}
                  </span>
                </span>
                <GuideTip
                  id={KEY_GUIDE[board.source as ApiKeyKind]}
                  label={t('aboutBoard', { name })}
                />
                {board.status === 'off' && (
                  <Tip text={t('addKeyTip', { name })}>
                    <button
                      type="button"
                      aria-expanded={adding === board.source}
                      onClick={() => {
                        setAdding(adding === board.source ? null : board.source);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-brand-400 px-2 text-xs font-semibold whitespace-nowrap text-black hover:bg-brand-300"
                    >
                      <Icon icon={Plus} size="xs" />
                      {t('addKey')}
                    </button>
                  </Tip>
                )}
                {board.status === 'shared' && (
                  <span className="text-xs whitespace-nowrap text-slate-600">{t('lent')}</span>
                )}
                {board.status === 'mine' && (
                  <Tip text={t('switchTip', { name })}>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={t('switchLabel', { name })}
                      disabled={pause.isPending}
                      onClick={() => {
                        pause.mutate({ kind: board.source as ApiKeyKind, paused: on });
                      }}
                      className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        on ? 'bg-slate-900' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-5 w-5 rounded-full transition-transform ${
                          on ? 'translate-x-5 bg-brand-400' : 'bg-white'
                        }`}
                      />
                    </button>
                  </Tip>
                )}
              </div>
              {isOpen && (
                <div className="relative mt-2 rounded-lg border border-brand-400 bg-white p-3 pr-9">
                  {/* A plain ✕ needs no tooltip (CLAUDE.md), so it has only its label. */}
                  <button
                    type="button"
                    aria-label={t('close')}
                    onClick={close}
                    className="absolute top-2 right-2 rounded p-1 text-slate-500 hover:bg-slate-100"
                  >
                    <Icon icon={X} size="xs" />
                  </button>
                  <KeyBox source={board.source} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
