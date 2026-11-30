import {
  useAlertJobs,
  useCheckAlertEmails,
  useSetAlertChromeReminder,
  useSetAlertJobs,
  useSetAlertSender,
} from '@jobsearch/data';
import { useFormatter, useTranslations } from 'next-intl';
import { useId } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { useErrorText } from '../../../i18n/useErrorText';
import { ChipCheckbox } from '../../add-jobs/components/Field';

/**
 * Settings › Gmail: add the jobs in job alert emails to Job posts. One switch, then the boards
 * whose alerts are read (each a tick chip with its job count) and a "Check now" button.
 */
export function AlertJobsSettings() {
  const t = useTranslations('Settings.mail');
  const errorText = useErrorText();
  const format = useFormatter();
  const sendersId = useId();
  const alerts = useAlertJobs();
  const setOn = useSetAlertJobs();
  const setSender = useSetAlertSender();
  const check = useCheckAlertEmails();
  const setReminder = useSetAlertChromeReminder();
  if (!alerts.data) return null;
  const on = (setOn.isPending ? setOn.variables : undefined) ?? alerts.data.on;
  const error = setOn.error ?? setSender.error ?? check.error ?? setReminder.error;
  const reminder =
    (setReminder.isPending ? setReminder.variables : undefined) ?? alerts.data.chromeReminder;
  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      <label className="flex items-start gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={on}
          disabled={setOn.isPending}
          onChange={(event) => {
            setOn.mutate(event.target.checked);
          }}
          className="mt-0.5 h-4 w-4 rounded border-slate-300"
        />
        <span>
          {t('alerts')} <InfoTip label={t('alerts')} text={t('alertsHint')} />
          <span className="block text-xs text-slate-600">{t('alertsReadOnly')}</span>
        </span>
      </label>
      {on && (
        <div className="space-y-2 pl-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span id={sendersId} className="text-xs font-semibold text-slate-700">
              {t('alertSenders')}
            </span>
            <InfoTip label={t('alertSenders')} text={t('alertSendersHint')} />
            <div role="group" aria-labelledby={sendersId} className="flex flex-wrap gap-1.5">
              {alerts.data.senders.map((sender) => (
                <ChipCheckbox
                  key={sender.board}
                  label={t('alertSender', { name: sender.name, count: sender.jobs })}
                  aria-label={t('alertSenderLabel', { name: sender.name })}
                  checked={sender.on}
                  disabled={setSender.isPending}
                  onChange={() => {
                    setSender.mutate({ board: sender.board, on: !sender.on });
                  }}
                />
              ))}
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={reminder}
              disabled={setReminder.isPending}
              onChange={(event) => {
                setReminder.mutate(event.target.checked);
              }}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>
              {t('chromeReminder')}{' '}
              <InfoTip label={t('chromeReminder')} text={t('chromeReminderHint')} />
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={check.isPending}
              onClick={() => {
                check.mutate();
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {check.isPending ? t('alertsChecking') : t('alertsCheck')}
            </button>
            {alerts.data.checkedAt && (
              <span className="text-xs text-slate-600">
                {t('alertsLastChecked', {
                  date: format.dateTime(new Date(alerts.data.checkedAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })}
              </span>
            )}
          </div>
          {check.data && (
            <p role="status" className="text-xs text-emerald-700">
              {t('alertsChecked', {
                mails: check.data.mails,
                added: check.data.added,
                completed: check.data.completed,
                skipped: check.data.skipped,
              })}
            </p>
          )}
          {check.data?.warnings.map((warning) => (
            <p key={warning} role="alert" className="text-xs text-red-700">
              {warning}
            </p>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
