import type { ContactEvidence, ContactJobState, EmailState, JobContact } from '@jobsearch/data';
import { useMergeContacts, useRemoveContact, useSetContactState } from '@jobsearch/data';
import { Check, ChevronDown, ChevronUp, Mail, Pencil, Star, Undo2, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Hint } from '../../../components/Hint';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import type { BadgeTone } from '../components/Badge';
import { Badge } from '../components/Badge';
import { Indicators } from './Indicators';
import { ReasonLine, RoleMenu, TeamChip } from './Reasons';

const EMAIL_TONE: Record<EmailState, BadgeTone> = {
  PUBLISHED: 'green',
  USER_ADDED: 'purple',
  MX_FOUND: 'blue',
  MX_MISSING: 'orange',
  BOUNCED: 'red',
  PROVIDER_VALID: 'green',
  PROVIDER_RISKY: 'orange',
};

const SOURCE_TONE = {
  JOB_AD: 'blue',
  IMPRESSUM: 'gray',
  TEAM_PAGE: 'green',
  CAREER_PAGE: 'green',
  USER_ADDED: 'purple',
  HUNTER: 'blue',
} as const;

const BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.at(-1)?.[0] ?? '')).toUpperCase();
}

/** The email with every state we know about it. "MX found" is never shown as "verified". */
function EmailLine({ contact, all }: { contact: JobContact; all: boolean }) {
  const t = useTranslations('Jobs.people');
  if (!contact.email) return <p className="text-xs text-slate-500">{t('noEmail')}</p>;
  const states = [...new Set(contact.emailChecks.map((check) => check.state))];
  const bounced = states.includes('BOUNCED');
  const shown = all ? states : states.slice(-1);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      <span className={bounced ? 'text-red-800 line-through' : 'text-slate-800'}>
        {contact.email}
      </span>
      {shown.map((state) => (
        <Badge key={state} tone={EMAIL_TONE[state]} title={t(`email.${state}`)}>
          {t(`emailShort.${state}`)}
        </Badge>
      ))}
    </div>
  );
}

/** Every proof: the source, the exact words, when it was read, and the link. */
export function Evidence({
  evidence,
  focus,
}: {
  evidence: ContactEvidence[];
  focus: number | null;
}) {
  const t = useTranslations('Jobs.people');
  const format = useFormatter();
  const focused = useRef<HTMLLIElement>(null);
  // "See proof" scrolls to the proof the reason rests on.
  useEffect(() => {
    focused.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focus]);
  return (
    <ul className="space-y-2">
      {evidence.map((proof) => (
        <li
          key={proof.id}
          ref={proof.id === focus ? focused : undefined}
          className={`rounded-lg border bg-slate-50 p-2.5 ${
            proof.id === focus ? 'border-amber-400 ring-2 ring-amber-200' : 'border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Badge tone={SOURCE_TONE[proof.source]}>{t(`source.${proof.source}`)}</Badge>
            {proof.byAi && <Badge tone="purple">{t('byAi')}</Badge>}
            <span className="ml-auto">
              {t('readOn', {
                date: format.dateTime(new Date(proof.readAt), { dateStyle: 'medium' }),
              })}
            </span>
          </div>
          <blockquote className="mt-1.5 border-l-2 border-amber-400 pl-2 text-sm whitespace-pre-line text-slate-800">
            {proof.quote}
          </blockquote>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            {proof.quoteMatched ? (
              <span className="text-emerald-700">
                <Icon icon={Check} size="xs" inline />
                {t('quoteOk')}
              </span>
            ) : (
              <span className="text-amber-700">{t('quoteMissing')}</span>
            )}
            <a
              href={proof.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="ml-auto max-w-full truncate text-slate-600 underline hover:text-slate-900"
            >
              {proof.url}
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  contact: JobContact;
  jobId: string;
  /** Same-name pairs you said are two people, so the Merge question is not asked again. */
  separate: ReadonlySet<number>;
  onKeepSeparate: (contact: JobContact) => void;
  /**
   * Opens a message to this person (shown once you keep them): a saved message by its id, or a
   * new one (null). Without Outreach it is the one-off draft.
   */
  onDraft: (contact: JobContact, threadId: number | null) => void;
  /** Outreach is on for you: saved messages, versions and follow-ups. */
  outreachOn?: boolean;
  /** Opens this person across all your jobs (W2). */
  onAllJobs?: (contact: JobContact) => void;
}

/** One person on the People tab: who, why we think so, the email, and what you can do. */
export function ContactCard({
  contact,
  jobId,
  separate,
  onKeepSeparate,
  onDraft,
  outreachOn = false,
  onAllJobs,
}: Props) {
  const t = useTranslations('Jobs.people');
  const tm = useTranslations('Jobs.people.outreach');
  const [focus, setFocus] = useState<number | null>(null);
  const format = useFormatter();
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<'block' | 'delete' | null>(null);
  const setState = useSetContactState(jobId);
  const remove = useRemoveContact();
  const merge = useMergeContacts();
  const isNew = contact.state === 'NEW';
  const sameName = contact.sameNameIds.filter((id) => !separate.has(id));
  const error = setState.error ?? remove.error ?? merge.error;
  const change = (state: ContactJobState) => {
    setState.mutate({ contactId: contact.id, state });
  };

  return (
    <article
      className={`rounded-xl border border-slate-200 bg-white p-3 ${isNew ? 'border-l-4 border-l-amber-400' : ''}`}
      aria-label={contact.name}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-amber-300"
        >
          {initials(contact.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(!open);
              }}
              aria-expanded={open}
              className="text-left text-sm font-semibold text-slate-900 hover:underline"
            >
              {contact.name}
            </button>
            {contact.recommended && (
              <Badge tone="flag" title={t('recommendedTip')}>
                <Icon icon={Star} size="xs" inline />
                {t('recommended')}
              </Badge>
            )}
            {contact.roleKind !== 'LEGAL' && <TeamChip team={contact.teamMatch} />}
            {isNew && <Badge tone="orange">{t('new')}</Badge>}
            {contact.state === 'KEPT' && <Badge tone="green">{t('kept')}</Badge>}
            {contact.state === 'NOT_RELEVANT' && <Badge>{t('notRelevant')}</Badge>}
            {contact.sentAt && contact.threads.length === 0 && (
              <Badge tone="green" title={t('sentHint')}>
                {t('sent')}
              </Badge>
            )}
          </div>
          {contact.title && <p className="text-xs text-slate-600">{contact.title}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {contact.state !== 'KEPT' && (
            <TipButton
              tip={t('keepTip')}
              tone="yes"
              onClick={() => {
                change('KEPT');
              }}
            >
              <Icon icon={Check} />
            </TipButton>
          )}
          {contact.state !== 'NOT_RELEVANT' && (
            <TipButton
              tip={t('notRelevantTip')}
              tone="no"
              onClick={() => {
                change('NOT_RELEVANT');
              }}
            >
              <Icon icon={X} />
            </TipButton>
          )}
          {contact.state === 'KEPT' && (
            <Tip text={outreachOn ? tm('writeTip') : t('draftTip')}>
              <button
                type="button"
                className={BUTTON}
                onClick={() => {
                  onDraft(contact, null);
                }}
              >
                <Icon icon={Pencil} size="xs" inline />
                {outreachOn ? tm('write') : t('draftButton')}
              </button>
            </Tip>
          )}
          {contact.roleKind !== 'LEGAL' && <RoleMenu contact={contact} jobId={jobId} />}
          {!isNew && (
            <TipButton
              tip={t('backToNewTip')}
              tone="plain"
              onClick={() => {
                change('NEW');
              }}
            >
              <Icon icon={Undo2} />
            </TipButton>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-2">
        <ReasonLine
          contact={contact}
          onSeeProof={(id) => {
            setFocus(id);
            setOpen(true);
          }}
        />
        {outreachOn && contact.threads.length > 0 && (
          <ul aria-label={tm('messagesTip')} className="flex flex-wrap gap-1.5">
            {contact.threads.map((thread) => (
              <li key={thread.id}>
                <Tip text={tm('openTip')}>
                  <button
                    type="button"
                    onClick={() => {
                      onDraft(contact, thread.id);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ${
                      thread.status === 'FOLLOW_UP_DUE'
                        ? 'bg-amber-50 font-semibold text-amber-900 ring-amber-300'
                        : 'bg-slate-50 text-slate-700 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon icon={Mail} size="xs" inline />
                    {tm(`purpose.${thread.purpose}`)} · {tm(`status.${thread.status}`)}
                  </button>
                </Tip>
              </li>
            ))}
          </ul>
        )}
        <Indicators contact={contact} />
        <EmailLine contact={contact} all={open} />
      </div>

      {sameName.length > 0 && (
        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
          <p>
            <strong>{t('possiblySame')}</strong> · {t('possiblySameText')}
          </p>
          <div className="mt-2 flex gap-1.5">
            <Hint tip={t('mergeTip')}>
              <button
                type="button"
                className={BUTTON}
                disabled={merge.isPending}
                onClick={() => {
                  const other = sameName[0];
                  if (other !== undefined) merge.mutate({ keepId: contact.id, mergeId: other });
                }}
              >
                {t('merge')}
              </button>
            </Hint>
            <Tip text={t('keepSeparateTip')}>
              <button
                type="button"
                className={BUTTON}
                onClick={() => {
                  onKeepSeparate(contact);
                }}
              >
                {t('keepSeparate')}
              </button>
            </Tip>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {errorText(error)}
        </p>
      )}

      <button
        type="button"
        onClick={() => {
          setOpen(!open);
        }}
        aria-expanded={open}
        className="mt-2 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <Icon icon={open ? ChevronUp : ChevronDown} size="xs" />{' '}
        {t('evidenceCount', { count: contact.evidence.length })}
      </button>

      {open && (
        <div className="mt-2 space-y-2">
          <Evidence evidence={contact.evidence} focus={focus} />
          {contact.otherJobs > 0 &&
            (onAllJobs ? (
              <Tip text={t('person.allJobsTip')}>
                <button
                  type="button"
                  onClick={() => {
                    onAllJobs(contact);
                  }}
                  className="text-xs font-medium text-slate-700 underline hover:text-slate-900"
                >
                  {t('person.allJobs', { count: contact.otherJobs + 1 })}
                </button>
              </Tip>
            ) : (
              <p className="text-xs text-slate-600">
                {t('otherJobs', { count: contact.otherJobs })}
              </p>
            ))}
          <p className="text-xs text-slate-500">
            {contact.keptUntil
              ? t('keptUntil', {
                  date: format.dateTime(new Date(contact.keptUntil), { dateStyle: 'medium' }),
                })
              : t('keptWhileApplying')}{' '}
            {t('inExport')}
          </p>
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-xs text-red-900">
              <span>{confirm === 'block' ? t('blockConfirm') : t('deleteConfirm')}</span>
              <TipButton
                tip={confirm === 'block' ? t('block') : t('delete')}
                tone="no"
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate({ contactId: contact.id, block: confirm === 'block' });
                }}
              >
                <Icon icon={Check} />
              </TipButton>
              <TipButton
                tip={t('cancel')}
                tone="plain"
                onClick={() => {
                  setConfirm(null);
                }}
              >
                <Icon icon={X} />
              </TipButton>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              <Hint tip={t('blockTip')}>
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => {
                    setConfirm('block');
                  }}
                >
                  {t('block')}
                </button>
              </Hint>
              <Tip text={t('deleteTip')}>
                <button
                  type="button"
                  className={`${BUTTON} text-red-700`}
                  onClick={() => {
                    setConfirm('delete');
                  }}
                >
                  {t('delete')}
                </button>
              </Tip>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
