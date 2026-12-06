import type {
  JobContact,
  OutreachMessage,
  OutreachStatus,
  OutreachThread,
  OutreachTone,
} from '@jobsearch/data';
import {
  useDeleteOutreach,
  useImproveOutreach,
  useOutreachRevisions,
  useOutreachThread,
  useRegenerateOutreach,
  useSaveOutreachRevision,
  useSetOutreachFollowUp,
  useSetOutreachStatus,
  useStartFollowUp,
  useUndoOutreach,
} from '@jobsearch/data';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { Badge } from '../components/Badge';
import { CopyButton } from '../components/CopyButton';

const BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const PRIMARY =
  'inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50';
const FIELD =
  'w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-slate-900 focus:outline-none disabled:bg-slate-50 disabled:text-slate-700';
const LINKEDIN_NOTE = 200;
const TONES: (OutreachTone | undefined)[] = [undefined, 'SHORTER', 'WARMER', 'FORMAL'];
/** The status buttons, in the order they show, with the ones that move the thread on first. */
const STATUS_ORDER: OutreachStatus[] = [
  'READY',
  'SENT',
  'FOLLOW_UP_SENT',
  'REPLIED',
  'NO_RESPONSE',
  'DRAFTED',
  'CANCELLED',
];

/** The text you copy: subject, message and, once, where their details came from. */
function copyText(subject: string, body: string, sourceLine: string): string {
  const head = subject ? `${subject}\n\n` : '';
  return sourceLine ? `${head}${body}\n\n--\n${sourceLine}` : `${head}${body}`;
}

/** You may edit a step while it is not sent: the first message before "Sent", the next follow-up. */
function stepOpen(thread: OutreachThread, step: number, latest: OutreachMessage): boolean {
  if (!thread.allowedActions.includes('EDIT') || latest.sentAt) return false;
  return step === 0
    ? thread.status === 'DRAFTED' || thread.status === 'READY'
    : step === thread.followUpCount + 1;
}

/** yyyy-mm-dd for a date field, in UTC like the server's rule (tomorrow up to 60 days). */
function dayOf(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

function HintBox({
  text,
  yesTip,
  busy,
  onYes,
  onHide,
  hideTip,
}: {
  text: string;
  yesTip: string;
  busy: boolean;
  onYes: () => void;
  onHide: () => void;
  hideTip: string;
}) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900"
    >
      <p className="flex-1">{text}</p>
      <TipButton tip={yesTip} tone="yes" disabled={busy} onClick={onYes}>
        ✓
      </TipButton>
      <TipButton tip={hideTip} tone="plain" onClick={onHide}>
        ✕
      </TipButton>
    </div>
  );
}

/** Saved versions of one step, newest first. "Use this one" puts it in the editor. */
function Versions({
  thread,
  step,
  count,
  onUse,
}: {
  thread: OutreachThread;
  step: number;
  count: number;
  onUse: ((message: OutreachMessage) => void) | null;
}) {
  const t = useTranslations('Jobs.people.outreach');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const revisions = useOutreachRevisions(thread.id, step, open);
  return (
    <details
      className="text-xs text-slate-700"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
      }}
    >
      <summary className="cursor-pointer font-medium">{t('versions', { count })}</summary>
      <ul className="mt-2 space-y-1.5">
        {(revisions.data ?? []).map((message, i) => (
          <li
            key={message.id}
            className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 px-2 py-1.5"
          >
            <span className="font-medium">
              v{message.revision} · {t(`origin.${message.origin}`)}
            </span>
            <span className="text-slate-500">
              {format.dateTime(new Date(message.createdAt), {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
            {message.removed.length > 0 && (
              <span className="text-amber-800">
                {t('removed', { count: message.removed.length })}
              </span>
            )}
            {i > 0 && onUse && (
              <button
                type="button"
                className="ml-auto underline hover:text-slate-900"
                title={t('useVersionTip')}
                onClick={() => {
                  onUse(message);
                }}
              >
                {t('useVersion')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The dated history, newest first: what you did and what the reminders did. */
function History({ thread }: { thread: OutreachThread }) {
  const t = useTranslations('Jobs.people.outreach');
  const format = useFormatter();
  return (
    <details className="text-xs text-slate-700">
      <summary className="cursor-pointer font-medium">{t('history')}</summary>
      <ol className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3">
        {thread.events.map((event) => (
          <li key={event.id}>
            <span className="font-medium text-slate-900">{t(`event.${event.type}`)}</span>
            <span className="text-slate-500">
              {' '}
              · {format.dateTime(new Date(event.at), { dateStyle: 'medium' })}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** "Next follow-up": a date from tomorrow up to 60 days ahead, or no reminder. */
function FollowUpDate({ thread }: { thread: OutreachThread }) {
  const t = useTranslations('Jobs.people.outreach');
  const errorText = useErrorText();
  const save = useSetOutreachFollowUp(thread.id);
  const [day, setDay] = useState(dayOf(thread.followUpAt));
  const changed = day !== dayOf(thread.followUpAt);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
      <label className="flex items-center gap-2" title={t('dateTip')}>
        <span className="font-medium">{t('nextFollowUp')}</span>
        <input
          type="date"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
          }}
          className="h-8 rounded-md border border-slate-300 px-2 text-xs"
        />
      </label>
      {!thread.followUpAt && !changed && <span className="text-slate-500">{t('noReminder')}</span>}
      {changed && day && (
        <button
          type="button"
          className={BUTTON}
          disabled={save.isPending}
          onClick={() => {
            // Noon UTC, so the day you picked is the same day everywhere in Europe.
            save.mutate(`${day}T12:00:00.000Z`);
          }}
        >
          {t('setDate')}
        </button>
      )}
      {thread.followUpAt && (
        <button
          type="button"
          className={BUTTON}
          disabled={save.isPending}
          onClick={() => {
            setDay('');
            save.mutate(null);
          }}
        >
          {t('clearDate')}
        </button>
      )}
      {save.error && (
        <span role="alert" className="w-full text-red-700">
          {errorText(save.error)}
        </span>
      )}
    </div>
  );
}

/** The editor for one step: text, the locked source line, versions and the AI buttons. */
function StepEditor({
  thread,
  step,
  latest,
  revisions,
  contact,
}: {
  thread: OutreachThread;
  step: number;
  latest: OutreachMessage;
  revisions: number;
  contact: JobContact;
}) {
  const t = useTranslations('Jobs.people.outreach');
  const errorText = useErrorText();
  const save = useSaveOutreachRevision(thread.id);
  const regenerate = useRegenerateOutreach(thread.id);
  const improve = useImproveOutreach(thread.id);
  // Your unsaved text, for this version; it resets when a new version comes from the server.
  const [draft, setDraft] = useState<{ base: number; subject: string; body: string } | null>(null);
  const [aiLeft, setAiLeft] = useState<number | null>(null);
  const text = draft?.base === latest.id ? draft : { subject: latest.subject, body: latest.body };
  const dirty = text.subject !== latest.subject || text.body !== latest.body;
  const open = stepOpen(thread, step, latest);
  const linkedIn = thread.channel === 'LINKEDIN';
  const note = thread.purpose === 'LINKEDIN_CONNECT' && step === 0;
  const max = note
    ? LINKEDIN_NOTE - (latest.sourceLine ? latest.sourceLine.length + 1 : 0)
    : undefined;
  const busy = save.isPending || regenerate.isPending || improve.isPending;
  const error = save.error ?? regenerate.error ?? improve.error;
  const edit = (next: { subject?: string; body?: string }) => {
    setDraft({ base: latest.id, ...text, ...next });
  };
  const mailto =
    thread.channel === 'EMAIL' && contact.email
      ? `mailto:${contact.email}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(
          copyText('', text.body, latest.sourceLine),
        )}`
      : null;

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        {t('version', { n: latest.revision })} · {t(`origin.${latest.origin}`)}
      </p>
      {!linkedIn && (
        <label className="block space-y-1 text-xs text-slate-600">
          <span>{t('subject')}</span>
          <input
            value={text.subject}
            disabled={!open}
            onChange={(e) => {
              edit({ subject: e.target.value });
            }}
            className={FIELD}
          />
        </label>
      )}
      <label className="block space-y-1 text-xs text-slate-600">
        <span>{t('body')}</span>
        <textarea
          value={text.body}
          rows={note ? 4 : 10}
          disabled={!open}
          onChange={(e) => {
            edit({ body: e.target.value });
          }}
          className={FIELD}
        />
      </label>
      {max !== undefined && (
        <p
          className={`text-right text-xs ${text.body.length > max ? 'text-red-700' : 'text-slate-500'}`}
        >
          {t('chars', { count: text.body.length, max })}
        </p>
      )}
      {note && <p className="text-xs text-slate-600">{t('linkedinLimit')}</p>}
      {latest.sourceLine && (
        <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
          <p className="mb-1 flex items-center gap-1 font-medium text-slate-800">
            🔒 {t('sourceLine')} <InfoTip label={t('sourceLine')} text={t('sourceLineTip')} />
          </p>
          <p>{latest.sourceLine}</p>
        </div>
      )}
      {latest.removed.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs">
          <p className="font-medium text-amber-900">
            {t('removed', { count: latest.removed.length })}
          </p>
          <ul className="mt-1 list-disc pl-4 text-amber-900">
            {latest.removed.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={copyText(linkedIn ? '' : text.subject, text.body, latest.sourceLine)} />
        {mailto && (
          <a href={mailto} className={BUTTON}>
            ↗ {t('channel.EMAIL')}
          </a>
        )}
        {open && (
          <>
            <button
              type="button"
              className={PRIMARY}
              title={t('saveTip')}
              disabled={!dirty || busy}
              onClick={() => {
                save.mutate({ step, subject: text.subject, body: text.body });
              }}
            >
              {t('save')}
            </button>
            {thread.allowedActions.includes('REGENERATE') && (
              <button
                type="button"
                className={BUTTON}
                title={t('regenerateTip')}
                disabled={busy}
                onClick={() => {
                  regenerate.mutate(step);
                }}
              >
                ↻ {t('regenerate')}
              </button>
            )}
          </>
        )}
        {save.isSuccess && !dirty && (
          <span role="status" className="text-xs text-emerald-700">
            ✓ {t('saved')}
          </span>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-1.5">
          {TONES.map((tone) => {
            const label = t(`tone.${tone ?? 'NONE'}`);
            return (
              <button
                key={tone ?? 'NONE'}
                type="button"
                className={BUTTON}
                title={t('improveTip', { tone: label })}
                disabled={busy || aiLeft === 0}
                onClick={() => {
                  improve.mutate(
                    { step, tone },
                    {
                      onSuccess: (res) => {
                        setAiLeft(res.aiLeftToday);
                      },
                    },
                  );
                }}
              >
                {tone ? label : `✦ ${label}`}
              </button>
            );
          })}
          {aiLeft !== null && (
            <span className="text-xs text-slate-500">{t('aiLeft', { left: aiLeft })}</span>
          )}
        </div>
      )}
      <Versions
        thread={thread}
        step={step}
        count={revisions}
        onUse={
          open
            ? (message) => {
                setDraft({ base: latest.id, subject: message.subject, body: message.body });
              }
            : null
        }
      />
    </div>
  );
}

/**
 * One saved message: its steps (first message, follow-ups), the status buttons for what you did,
 * the reminder date, the reply and no-response hints, history and Undo. Nothing is sent.
 */
export function ThreadView({
  threadId,
  contact,
  onBack,
}: {
  threadId: number;
  contact: JobContact;
  onBack: () => void;
}) {
  const t = useTranslations('Jobs.people.outreach');
  const format = useFormatter();
  const errorText = useErrorText();
  const query = useOutreachThread(threadId);
  const setStatus = useSetOutreachStatus(threadId);
  const followUp = useStartFollowUp(threadId);
  const undo = useUndoOutreach(threadId);
  const remove = useDeleteOutreach();
  const [picked, setPicked] = useState<number | null>(null);
  const [hidden, setHidden] = useState<{ reply: boolean; none: boolean }>({
    reply: false,
    none: false,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const back = (
    <button type="button" onClick={onBack} className="text-sm text-slate-600 hover:text-slate-900">
      ← {t('back')}
    </button>
  );
  if (query.isPending) {
    return (
      <div className="space-y-3">
        {back}
        <p className="text-sm text-slate-500">{t('loading')}</p>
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
  const thread = query.data;
  const steps = thread.steps;
  const lastStep = steps.at(-1)?.step ?? 0;
  const step = steps.find((s) => s.step === (picked ?? lastStep)) ?? steps.at(-1);
  const nextStep = thread.followUpCount + 1;
  const busy = setStatus.isPending || followUp.isPending || undo.isPending;
  const error = setStatus.error ?? followUp.error ?? undo.error ?? remove.error;
  const statusLabel = (status: OutreachStatus) =>
    status === 'FOLLOW_UP_SENT' ? t('followUpSent', { n: nextStep }) : t(statusKey(status));
  const statusTip = (status: OutreachStatus) =>
    status === 'FOLLOW_UP_SENT' ? t('followUpSentTip') : t(`${statusKey(status)}Tip`);
  const buttons = STATUS_ORDER.filter((s) => thread.allowedStatuses.includes(s));

  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-slate-900">
          {t('heading', { name: contact.name })}
        </h3>
        <Badge tone={thread.status === 'FOLLOW_UP_DUE' ? 'flag' : 'gray'}>
          {t(`status.${thread.status}`)}
        </Badge>
      </div>
      <p className="text-xs text-slate-600">
        {t(`purpose.${thread.purpose}`)} · {t(`channel.${thread.channel}`)}
      </p>

      {thread.replyHint && !hidden.reply && thread.allowedStatuses.includes('REPLIED') && (
        <HintBox
          text={t('replyHint', {
            name: contact.name,
            date: format.dateTime(new Date(thread.replyHint.receivedAt), { dateStyle: 'medium' }),
            subject: thread.replyHint.subject,
          })}
          yesTip={t('hintYesReplied')}
          hideTip={t('hintHide')}
          busy={busy}
          onYes={() => {
            setStatus.mutate({ status: 'REPLIED', at: thread.replyHint?.receivedAt });
          }}
          onHide={() => {
            setHidden({ ...hidden, reply: true });
          }}
        />
      )}
      {thread.noResponseHint && !hidden.none && thread.allowedStatuses.includes('NO_RESPONSE') && (
        <HintBox
          text={t('noResponseHint')}
          yesTip={t('hintYesNoResponse')}
          hideTip={t('hintHide')}
          busy={busy}
          onYes={() => {
            setStatus.mutate({ status: 'NO_RESPONSE' });
          }}
          onHide={() => {
            setHidden({ ...hidden, none: true });
          }}
        />
      )}

      {steps.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-1.5">
          {steps.map((s) => (
            <button
              key={s.step}
              type="button"
              role="tab"
              aria-selected={s.step === step?.step}
              onClick={() => {
                setPicked(s.step);
              }}
              className={`rounded-full px-3 py-1 text-xs ring-1 ${
                s.step === step?.step
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
              }`}
            >
              {s.step === 0 ? t('stepFirst') : t('stepFollowUp', { n: s.step })}
            </button>
          ))}
        </div>
      )}

      {step && (
        <StepEditor
          key={step.step}
          thread={thread}
          step={step.step}
          latest={step.latest}
          revisions={step.revisions}
          contact={contact}
        />
      )}

      <section className="space-y-2 border-t border-slate-200 pt-3">
        <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t('record')}
        </h4>
        <div className="flex flex-wrap items-center gap-1.5">
          {thread.allowedActions.includes('START_FOLLOW_UP') &&
            !steps.some((s) => s.step === nextStep) && (
              <button
                type="button"
                className={PRIMARY}
                title={t('writeFollowUpTip')}
                disabled={busy}
                onClick={() => {
                  followUp.mutate(undefined, {
                    onSuccess: (message) => {
                      setPicked(message.step);
                    },
                  });
                }}
              >
                ✎ {t('writeFollowUp', { n: nextStep })}
              </button>
            )}
          {buttons.map((status) => (
            <button
              key={status}
              type="button"
              className={status === 'SENT' || status === 'FOLLOW_UP_SENT' ? PRIMARY : BUTTON}
              title={statusTip(status)}
              disabled={busy}
              onClick={() => {
                setStatus.mutate({ status });
              }}
            >
              {status === 'SENT' || status === 'FOLLOW_UP_SENT' || status === 'REPLIED' ? '✓ ' : ''}
              {statusLabel(status)}
            </button>
          ))}
          {thread.allowedActions.includes('UNDO') && (
            <button
              type="button"
              className={BUTTON}
              title={t('undoTip')}
              disabled={busy}
              onClick={() => {
                undo.mutate();
              }}
            >
              ↶ {t('undo')}
            </button>
          )}
        </div>
        {thread.allowedActions.includes('SET_FOLLOW_UP') && (
          <FollowUpDate key={thread.followUpAt ?? 'none'} thread={thread} />
        )}
        {error && (
          <p role="alert" className="text-xs text-red-700">
            {errorText(error)}
          </p>
        )}
      </section>

      <History thread={thread} />

      {confirmDelete ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-xs text-red-900">
          <span>{t('deleteConfirm')}</span>
          <TipButton
            tip={t('delete')}
            tone="no"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(thread.id, { onSuccess: onBack });
            }}
          >
            ✓
          </TipButton>
          <TipButton
            tip={t('hintHide')}
            tone="plain"
            onClick={() => {
              setConfirmDelete(false);
            }}
          >
            ✕
          </TipButton>
        </div>
      ) : (
        <button
          type="button"
          className={`${BUTTON} text-red-700`}
          title={t('deleteTip')}
          onClick={() => {
            setConfirmDelete(true);
          }}
        >
          {t('delete')}
        </button>
      )}
      <p className="text-xs text-slate-500">{t('neverSends')}</p>
    </div>
  );
}

/** The button text for each status you can set. */
function statusKey(status: OutreachStatus): string {
  const keys: Partial<Record<OutreachStatus, string>> = {
    READY: 'ready',
    SENT: 'sent',
    REPLIED: 'replied',
    NO_RESPONSE: 'noResponse',
    CANCELLED: 'cancel',
    DRAFTED: 'reopen',
  };
  return keys[status] ?? 'ready';
}
