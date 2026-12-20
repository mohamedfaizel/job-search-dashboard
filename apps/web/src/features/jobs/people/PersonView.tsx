import type { ContactJobDetail, OutreachThreadSummary } from '@jobsearch/data';
import { splitReasons, useContactDetail } from '@jobsearch/data';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { Badge } from '../components/Badge';
import { Evidence } from './ContactCard';
import { RoleBars } from './Indicators';
import { TeamChip } from './Reasons';

type Tab = 'proof' | 'jobs' | 'history';

/** The main reason for one job, in plain words made from its code. */
function JobReason({ job }: { job: ContactJobDetail }) {
  const t = useTranslations('Jobs.people');
  const { main } = splitReasons(job.reasons);
  if (!main) return <span className="text-slate-400">—</span>;
  return <>{t(`reason.${main.code}`, { days: main.days ?? 0 })}</>;
}

function ThreadBadges({ threads }: { threads: OutreachThreadSummary[] }) {
  const t = useTranslations('Jobs.people.outreach');
  if (!threads.length) return <span className="text-slate-400">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {threads.map((thread) => (
        <Badge key={thread.id} tone={thread.status === 'FOLLOW_UP_DUE' ? 'flag' : 'gray'}>
          {t(`status.${thread.status}`)}
        </Badge>
      ))}
    </span>
  );
}

/**
 * One person across all your jobs (W2), inside the People tab: the proof they share, and for each
 * job their relevance, team, reason and your messages. The same person can fit one job well and
 * another badly, so relevance is never shown for the person alone.
 */
export function PersonView({
  contactId,
  jobId,
  onBack,
}: {
  contactId: number;
  jobId: string;
  onBack: () => void;
}) {
  const t = useTranslations('Jobs.people.person');
  const tp = useTranslations('Jobs.people');
  const tm = useTranslations('Jobs.people.outreach');
  const ts = useTranslations('Jobs.status');
  const format = useFormatter();
  const errorText = useErrorText();
  const query = useContactDetail(contactId);
  const [tab, setTab] = useState<Tab>('jobs');
  const back = (
    <button type="button" onClick={onBack} className="text-sm text-slate-600 hover:text-slate-900">
      ← {tp('draft.back')}
    </button>
  );
  if (query.isPending) {
    return (
      <div className="space-y-3">
        {back}
        <p className="text-sm text-slate-500">{tp('loading')}</p>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="space-y-3">
        {back}
        <p role="alert" className="text-sm text-red-700">
          {errorText(query.error)}
        </p>
      </div>
    );
  }
  const person = query.data;
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  const history = person.jobs
    .flatMap((job) => job.threads.map((thread) => ({ job, thread })))
    .sort((a, b) => (b.thread.sentAt ?? '').localeCompare(a.thread.sentAt ?? ''));
  const tabs: { id: Tab; label: string }[] = [
    { id: 'proof', label: t('tabProof', { count: person.evidence.length }) },
    { id: 'jobs', label: t('tabJobs', { count: person.jobs.length }) },
    { id: 'history', label: t('tabHistory') },
  ];

  return (
    <div className="space-y-4">
      {back}
      <div>
        <h3 className="text-base font-semibold text-slate-900">{person.name}</h3>
        <p className="text-xs text-slate-600">
          {[person.title, person.company].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div role="tablist" aria-label={t('tabsLabel')} className="flex flex-wrap gap-1.5">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
            }}
            className={`rounded-full px-3 py-1 text-xs ring-1 ${
              tab === id
                ? 'bg-slate-900 text-white ring-slate-900'
                : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'proof' && (
        <div role="tabpanel" className="space-y-2">
          <p className="text-xs text-slate-600">{t('proofShared')}</p>
          <Evidence evidence={person.evidence} focus={null} />
          <p className="text-xs text-slate-500">
            {person.keptUntil
              ? tp('keptUntil', { date: date(person.keptUntil) })
              : tp('keptWhileApplying')}
          </p>
        </div>
      )}

      {tab === 'jobs' && (
        <div role="tabpanel" className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1.5 pr-2 font-medium">{t('colJob')}</th>
                <th className="py-1.5 pr-2 font-medium">{tp('indicators.roleName')}</th>
                <th className="py-1.5 pr-2 font-medium">{t('colWhy')}</th>
                <th className="py-1.5 font-medium">{t('colMessages')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {person.jobs.map((job) => (
                <tr key={job.jobId} aria-current={job.jobId === jobId ? 'true' : undefined}>
                  <td className="py-2 pr-2 align-top">
                    {job.jobId === jobId ? (
                      <span className="font-medium">{job.jobTitle}</span>
                    ) : (
                      <Tip text={t('openJobTip')}>
                        <Link
                          href={`/jobs?job=${encodeURIComponent(job.jobId)}&tab=people`}
                          className="font-medium underline hover:text-amber-700"
                        >
                          {job.jobTitle}
                        </Link>
                      </Tip>
                    )}
                    <span className="block text-slate-500">
                      {job.jobId === jobId
                        ? t('thisJob')
                        : job.applicationStatus
                          ? ts(job.applicationStatus)
                          : ts('NONE')}
                    </span>
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <RoleBars level={job.roleRelevance} />
                      {tp(`indicators.role.${job.roleRelevance}`)}
                    </span>
                    <span className="mt-1 block">
                      <TeamChip team={job.teamMatch} />
                    </span>
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <JobReason job={job} />
                  </td>
                  <td className="py-2 align-top">
                    <ThreadBadges threads={job.threads} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'history' && (
        <div role="tabpanel">
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">{t('noMessages')}</p>
          ) : (
            <ol className="space-y-1.5 border-l-2 border-slate-200 pl-3 text-xs">
              {history.map(({ job, thread }) => (
                <li key={thread.id}>
                  <span className="font-medium text-slate-900">
                    {tm(`purpose.${thread.purpose}`)} · {tm(`status.${thread.status}`)}
                  </span>
                  <span className="text-slate-500">
                    {' '}
                    · {job.jobTitle}
                    {thread.sentAt ? ` · ${t('sentOn', { date: date(thread.sentAt) })}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
