'use client';

import { useAdminConversations, useAdminQueues, useKeyPool, useMe } from '@jobsearch/data';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { KeyboardEvent } from 'react';
import { useState } from 'react';
import { InfoTip } from '../../components/InfoTip';
import { AccessPanel } from './components/AccessPanel';
import { KeyPoolPanel } from './components/KeyPoolPanel';
import { LimitsPanel } from './components/LimitsPanel';
import { MessagesPanel } from './components/MessagesPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { PeopleRolloutPanel } from './components/PeopleRolloutPanel';
import { PhoneAppPanel } from './components/PhoneAppPanel';
import { QueuesPanel } from './components/QueuesPanel';
import { UsersPanel } from './components/UsersPanel';
import { VideosPanel } from './components/VideosPanel';

const TABS = [
  'overview',
  'users',
  'messages',
  'access',
  'people',
  'limits',
  'queues',
  'keys',
  'videos',
  'phone',
] as const;
type Tab = (typeof TABS)[number];

/**
 * Admin: manage the accounts and settings of this server. Only admins get here from the avatar
 * menu; anyone else who types the address sees a short note, and the API refuses their calls
 * anyway.
 */
export function AdminPage() {
  const t = useTranslations('Admin');
  const { data: me } = useMe();
  const params = useSearchParams();
  // The bell links to /admin?tab=keys.
  const [tab, setTab] = useState<Tab>(() => {
    const asked = params.get('tab');
    return asked && (TABS as readonly string[]).includes(asked) ? (asked as Tab) : 'overview';
  });
  const pool = useKeyPool(me?.role === 'ADMIN');
  const waiting = pool.data?.requests.length ?? 0;
  // The Messages tab shows how many messages wait for an answer.
  const conversations = useAdminConversations(me?.role === 'ADMIN');
  const unanswered = conversations.data?.reduce((sum, c) => sum + c.unread, 0) ?? 0;
  // Queues: a red count of jobs that gave up, or a red dot when no worker runs or jobs are stuck.
  const queues = useAdminQueues(me?.role === 'ADMIN').data;
  const queuesAlarm = queues?.alarm ?? false;
  const failed = queues?.failed.length ?? 0;
  if (!me) return null;

  // Arrow keys move between tabs, like any tab list.
  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] ?? 'overview';
    setTab(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  };

  return (
    <section aria-labelledby="admin-heading" className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-1.5">
        <h1 id="admin-heading" className="text-xl font-semibold text-slate-900">
          {t('title')}
        </h1>
        {me.role === 'ADMIN' && <InfoTip label={t('title')} text={t('intro')} />}
      </div>
      {me.role === 'ADMIN' ? (
        <>
          <div
            role="tablist"
            aria-label={t('tabs.label')}
            className="flex gap-1 overflow-x-auto border-b border-slate-300"
          >
            {TABS.map((id) => (
              <button
                key={id}
                id={`admin-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls={`admin-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onKeyDown={onKey}
                onClick={() => {
                  setTab(id);
                }}
                className="min-h-11 border-b-2 border-transparent px-3 text-sm whitespace-nowrap text-slate-600 hover:text-slate-900 aria-selected:border-slate-900 aria-selected:font-semibold aria-selected:text-slate-900 sm:px-4"
              >
                {t(`tabs.${id}`)}
                {id === 'messages' && unanswered > 0 && (
                  <>
                    <span
                      aria-hidden
                      className="ml-1.5 rounded-full bg-red-600 px-1.5 text-[11px] leading-4 font-semibold text-white"
                    >
                      {unanswered}
                    </span>
                    <span className="sr-only">{t('tabs.waiting', { count: unanswered })}</span>
                  </>
                )}
                {id === 'queues' && failed > 0 && (
                  <>
                    <span
                      aria-hidden
                      className="ml-1.5 rounded-full bg-red-600 px-1.5 text-[11px] leading-4 font-semibold text-white"
                    >
                      {failed}
                    </span>
                    <span className="sr-only">{t('tabs.failed', { count: failed })}</span>
                  </>
                )}
                {id === 'queues' && failed === 0 && queuesAlarm && (
                  <>
                    <span
                      aria-hidden
                      className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
                    />
                    <span className="sr-only">{t('tabs.alarm')}</span>
                  </>
                )}
                {id === 'keys' && waiting > 0 && (
                  <>
                    <span
                      aria-hidden
                      className="ml-1.5 rounded-full bg-brand-400 px-1.5 text-xs font-bold text-slate-900"
                    >
                      {waiting}
                    </span>
                    <span className="sr-only">{t('tabs.asking', { count: waiting })}</span>
                  </>
                )}
              </button>
            ))}
          </div>
          <div id={`admin-panel-${tab}`} role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
            {tab === 'overview' && <OverviewPanel />}
            {tab === 'users' && <UsersPanel meId={me.id} />}
            {tab === 'messages' && <MessagesPanel />}
            {tab === 'access' && <AccessPanel />}
            {tab === 'people' && <PeopleRolloutPanel meId={me.id} />}
            {tab === 'limits' && <LimitsPanel />}
            {tab === 'queues' && <QueuesPanel />}
            {tab === 'keys' && <KeyPoolPanel />}
            {tab === 'videos' && <VideosPanel />}
            {tab === 'phone' && <PhoneAppPanel />}
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
          {t('notAdmin')}
        </p>
      )}
    </section>
  );
}
