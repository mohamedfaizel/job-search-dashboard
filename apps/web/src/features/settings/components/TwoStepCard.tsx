'use client';

import {
  useConfirmTwoStep,
  useStartTwoStep,
  useStopTwoStep,
  useTwoStepStatus,
} from '@jobsearch/data';
import { Copy, Download, ShieldCheck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { CodeBoxes } from '@/components/CodeBoxes';
import { GuideTip } from '@/components/GuideTip';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { useErrorText } from '@/i18n/useErrorText';
import { Tip } from '../../../components/Tip';

const BUTTON =
  'inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50';
const MAIN =
  'inline-flex items-center gap-1 rounded-md border border-amber-500 bg-brand-400 px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-brand-300 disabled:opacity-50';

/** Hands the browser the backup codes as a text file. */
function saveCodes(codes: string[]): void {
  const url = URL.createObjectURL(new Blob([`${codes.join('\n')}\n`], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'job-search-hunter-backup-codes.txt';
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Settings › Account › 2-step login: Turn on shows a QR code for an authenticator app, the first
 * code from the app switches it on and shows 10 backup codes once. Turning off needs a code too,
 * so someone at an unlocked computer can't quietly switch it off.
 */
export function TwoStepCard() {
  const t = useTranslations('Settings.twoStep');
  const format = useFormatter();
  const errorText = useErrorText();
  const status = useTwoStepStatus();
  const start = useStartTwoStep();
  const confirm = useConfirmTwoStep();
  const stop = useStopTwoStep();
  const [code, setCode] = useState('');
  const [stopping, setStopping] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState<'key' | 'codes' | null>(null);
  const setup = start.data;
  const on = status.data?.on ?? false;
  const error = start.error ?? confirm.error ?? stop.error ?? status.error;

  const copy = (text: string, what: 'key' | 'codes') => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(what);
    });
  };

  const reset = () => {
    start.reset();
    confirm.reset();
    stop.reset();
    setCode('');
    setStopping(false);
  };

  return (
    <section aria-labelledby="two-step-title" className="space-y-2 py-2">
      <div className="flex min-h-9 flex-wrap items-center gap-1.5">
        <Icon icon={ShieldCheck} size="sm" className={on ? 'text-emerald-700' : 'text-slate-500'} />
        <h2 id="two-step-title" className="text-sm font-semibold text-slate-900">
          {t('title')}
        </h2>
        <InfoTip label={t('title')} text={t('tip')} />
        <GuideTip id="twoStep" />
        <span className="min-w-0 flex-1 text-xs text-slate-600">
          {status.isPending
            ? t('loading')
            : on && status.data
              ? t('on', {
                  date: status.data.since
                    ? format.dateTime(new Date(status.data.since), { dateStyle: 'medium' })
                    : '',
                  count: status.data.backupLeft,
                })
              : t('off')}
        </span>
        {!status.isPending && !setup && !stopping && !codes && (
          <Tip text={on ? t('turnOffTip') : t('turnOnTip')}>
            <button
              type="button"
              disabled={start.isPending}
              onClick={() => {
                if (on) setStopping(true);
                else start.mutate();
              }}
              className={on ? BUTTON : MAIN}
            >
              {on ? t('turnOff') : t('turnOn')}
            </button>
          </Tip>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(error)}
        </p>
      )}

      {setup && !codes && (
        <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50/60 p-3">
          <p className="text-sm text-slate-800">{t('scan')}</p>
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
            alt={t('scan')}
            className="mx-auto h-44 w-44 rounded bg-white p-1"
          />
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
            {t('key')}
            <code className="break-all rounded bg-white px-1.5 py-0.5 font-mono text-slate-900">
              {setup.secret}
            </code>
            <Tip text={t('copyKey')}>
              <button
                type="button"
                onClick={() => {
                  copy(setup.secret, 'key');
                }}
                className={BUTTON}
              >
                <Icon icon={Copy} size="xs" />
                {copied === 'key' ? t('copied') : t('copyKey')}
              </button>
            </Tip>
          </p>
          <p className="text-sm text-slate-800">{t('enterCode')}</p>
          <CodeBoxes
            value={code}
            label={t('code')}
            invalid={confirm.isError}
            disabled={confirm.isPending}
            onChange={setCode}
          />
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={code.length < 6 || confirm.isPending}
              onClick={() => {
                confirm.mutate(code, {
                  onSuccess: (list) => {
                    setCodes(list);
                    setCode('');
                  },
                });
              }}
              className={MAIN}
            >
              {t('confirm')}
            </button>
            <button type="button" onClick={reset} className={BUTTON}>
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      {codes && (
        <div className="space-y-2 rounded-md border border-emerald-300 bg-emerald-50 p-3">
          <p className="text-sm font-semibold text-slate-900">{t('backupTitle')}</p>
          <p className="text-xs text-slate-700">{t('backupIntro')}</p>
          <ul className="grid grid-cols-2 gap-1 font-mono text-sm text-slate-900 sm:grid-cols-5">
            {codes.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Tip text={t('copyCodes')}>
              <button
                type="button"
                onClick={() => {
                  copy(codes.join('\n'), 'codes');
                }}
                className={BUTTON}
              >
                <Icon icon={Copy} size="xs" />
                {copied === 'codes' ? t('copied') : t('copyCodes')}
              </button>
            </Tip>
            <Tip text={t('downloadTip')}>
              <button
                type="button"
                onClick={() => {
                  saveCodes(codes);
                }}
                className={BUTTON}
              >
                <Icon icon={Download} size="xs" />
                {t('download')}
              </button>
            </Tip>
            <button
              type="button"
              onClick={() => {
                setCodes(null);
                setCopied(null);
                reset();
              }}
              className={MAIN}
            >
              {t('done')}
            </button>
          </div>
        </div>
      )}

      {stopping && (
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
          <label className="block text-sm text-slate-800">
            {t('offIntro')}
            <input
              value={code}
              onChange={(event) => {
                setCode(event.target.value.trim());
              }}
              autoComplete="one-time-code"
              maxLength={12}
              className="mt-1 block w-40 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={code.length < 6 || stop.isPending}
              onClick={() => {
                stop.mutate(code, { onSuccess: reset });
              }}
              className={MAIN}
            >
              {t('turnOff')}
            </button>
            <button type="button" onClick={reset} className={BUTTON}>
              {t('cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
