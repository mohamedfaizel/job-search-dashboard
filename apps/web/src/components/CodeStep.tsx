'use client';

import type { AuthStep, User } from '@jobsearch/data';
import { useConfirmCode, useResendCode } from '@jobsearch/data';
import { CircleCheck, KeyRound, MailCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { SubmitEvent } from 'react';
import { useEffect, useState } from 'react';
import { Tip } from '@/components/Tip';
import { useErrorText } from '../i18n/useErrorText';
import { CodeBoxes } from './CodeBoxes';
import { Icon } from './Icon';

/** "0:45" */
const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * The code screen after Log in, Sign up or Google: the emailed code ("Check your email") or the
 * authenticator code (2-step login, with "Use a backup code"). Six boxes, a "Send again" timer
 * and "Wrong email? Change it". Calls `onDone` with the user once logged in.
 */
export function CodeStep({
  step,
  onDone,
  onBack,
}: {
  step: AuthStep;
  onDone: (user: User) => void;
  /** "Change it" / "Back": return to the form. */
  onBack: () => void;
}) {
  const t = useTranslations('Auth.code');
  const errorText = useErrorText();
  const confirm = useConfirmCode();
  const resend = useResendCode();
  const [current, setCurrent] = useState(step);
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [wait, setWait] = useState(step.resendIn ?? 0);
  const email = current.next === 'EMAIL_CODE';

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => {
      setWait((left) => left - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [wait]);

  const send = (value: string) => {
    if (!current.ticket) return;
    confirm.mutate(
      { step: current.next, ticket: current.ticket, code: value },
      {
        onSuccess: (next) => {
          if (next.next === 'DONE' && next.user) onDone(next.user);
          else {
            // A proven email can still need the 2-step code.
            setCurrent(next);
            setCode('');
            setBackup(false);
          }
        },
      },
    );
  };

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    send(code);
  }

  const done = confirm.isSuccess && confirm.data.next === 'DONE';

  return (
    <form
      onSubmit={onSubmit}
      aria-label={email ? t('emailTitle') : t('appTitle')}
      className="mt-6 space-y-4"
    >
      <div className="text-center">
        <Icon icon={email ? MailCheck : KeyRound} size="lg" className="mx-auto text-amber-600" />
        <h2 className="mt-2 text-lg font-semibold text-slate-900">
          {email ? t('emailTitle') : t('appTitle')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {email ? t('emailIntro', { email: current.sentTo ?? '' }) : t('appIntro')}
        </p>
      </div>
      {confirm.isError && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {errorText(confirm.error)}
        </p>
      )}
      {backup ? (
        <label className="block text-sm font-medium text-slate-700">
          {t('backupLabel')}
          <input
            value={code}
            onChange={(event) => {
              setCode(event.target.value.trim());
            }}
            autoComplete="off"
            placeholder="k7m2-q9xd"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      ) : (
        <CodeBoxes
          value={code}
          label={t('boxes')}
          invalid={confirm.isError}
          disabled={confirm.isPending || done}
          onChange={(next) => {
            setCode(next);
            // All six typed or pasted: check at once, no extra click needed.
            if (next.length === 6 && /^\d{6}$/.test(next)) send(next);
          }}
        />
      )}
      {done ? (
        <p
          role="status"
          className="flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700"
        >
          <Icon icon={CircleCheck} />
          {t('ok')}
        </p>
      ) : (
        <Tip text={t('confirmTip')}>
          <button
            type="submit"
            disabled={confirm.isPending || code.length < 6}
            className="w-full rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {confirm.isPending ? t('checking') : t('confirm')}
          </button>
        </Tip>
      )}
      <p className="text-center text-xs text-slate-600">
        {email ? (
          <>
            {wait > 0 ? (
              <span aria-live="polite">{t('sendAgainIn', { time: clock(wait) })}</span>
            ) : (
              <Tip text={t('sendAgainTip')}>
                <button
                  type="button"
                  disabled={resend.isPending}
                  onClick={() => {
                    if (!current.ticket) return;
                    resend.mutate(current.ticket, {
                      onSuccess: (next) => {
                        setCurrent(next);
                        setWait(next.resendIn ?? 45);
                      },
                    });
                  }}
                  className="font-medium text-brand-700 hover:underline"
                >
                  {t('sendAgain')}
                </button>
              </Tip>
            )}
            {' · '}
            {t('wrongEmail')}{' '}
            <button
              type="button"
              onClick={onBack}
              className="font-medium text-brand-700 hover:underline"
            >
              {t('changeIt')}
            </button>
          </>
        ) : (
          <>
            <Tip text={t('backupTip')}>
              <button
                type="button"
                onClick={() => {
                  setBackup(!backup);
                  setCode('');
                }}
                className="font-medium text-brand-700 hover:underline"
              >
                {backup ? t('useApp') : t('useBackup')}
              </button>
            </Tip>
            {' · '}
            <button
              type="button"
              onClick={onBack}
              className="font-medium text-brand-700 hover:underline"
            >
              {t('back')}
            </button>
          </>
        )}
      </p>
      {resend.isError && (
        <p role="alert" className="text-center text-xs text-red-700">
          {errorText(resend.error)}
        </p>
      )}
    </form>
  );
}
