'use client';

import type { AuthNext, AuthStep, SignupState, User } from '@jobsearch/data';
import { useLogIn, useSetLocale, useSignUp, useSignupState } from '@jobsearch/data';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { SubmitEvent } from 'react';
import { useId, useRef, useState } from 'react';
import { LegalLinks } from '@/features/site/LegalLinks';
import { APP_NAME } from '@/lib/app-name';
import { AFTER_LOGIN, safeNextPath } from '@/lib/safe-next';
import { useErrorText } from '../i18n/useErrorText';
import { CodeStep } from './CodeStep';
import { GoogleButton } from './GoogleButton';
import { LanguageSwitch } from './LanguageSwitch';
import { Logo } from './Logo';

export type AuthMode = 'log-in' | 'sign-up';

/** Why the sign-up page can't make an account now, as a message key; null when it can. */
function blockedNote(state: SignupState | undefined) {
  if (state === 'CLOSED') return 'signupClosed' as const;
  if (state === 'NEEDS_INVITE') return 'needsInvite' as const;
  if (state === 'INVITE_INVALID') return 'inviteInvalid' as const;
  return null;
}

/** A text field's value from a submitted form. */
function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

/** A code step the API sent us back to after Google (/login?step=TWO_STEP&ticket=…). */
function stepFromUrl(step: string | null, ticket: string | null): AuthStep | null {
  const steps: AuthNext[] = ['EMAIL_CODE', 'TWO_STEP'];
  if (!ticket || !steps.includes(step as AuthNext)) return null;
  return { next: step as AuthNext, user: null, ticket, sentTo: null, resendIn: null };
}

/** The Google error code the API sent us back with (/login?google=GOOGLE_DENIED). */
function googleError(code: string | null) {
  if (!code) return null;
  return /^[A-Z_]{3,40}$/.test(code) ? code : 'GOOGLE_FAILED';
}

const field =
  'mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-brand-500';

/**
 * The log-in and sign-up form. Each has its own page (/login, /signup), so a link can open
 * either one. After success you go back to the page you wanted (?next=/tracker). With no
 * ?next=, logging in opens About us; a new account goes to My Jobs (and its first-login steps).
 */
export function AuthForm({ mode }: { mode: AuthMode }) {
  const errorText = useErrorText();
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get('next');
  const next = safeNextPath(asked, AFTER_LOGIN);
  // /signup?invite=… from an invite link an admin made.
  const invite = params.get('invite');
  const signupState = useSignupState(invite, mode === 'sign-up');
  const blocked = mode === 'sign-up' ? blockedNote(signupState.data) : null;
  const logIn = useLogIn();
  const signUp = useSignUp();
  const active = mode === 'log-in' ? logIn : signUp;
  const id = useId();
  const t = useTranslations('Auth');
  const errors = useTranslations('Errors');
  const locale = useLocale();
  const setLocale = useSetLocale();
  // True when you picked a language on this page: it's then saved on your account.
  const picked = useRef(false);
  // The email code or 2-step code screen, when the API asks for one.
  const [step, setStep] = useState<AuthStep | null>(() =>
    stepFromUrl(params.get('step'), params.get('ticket')),
  );
  const google = googleError(params.get('google'));

  const finish = (user: User) => {
    if (picked.current && user.locale !== locale) setLocale.mutate(locale);
    // replace, not push: Back shouldn't return to the login form.
    router.replace(next);
  };

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = text(form, 'email');
    const password = text(form, 'password');
    const onSuccess = (reply: AuthStep) => {
      if (reply.next === 'DONE' && reply.user) finish(reply.user);
      else setStep(reply);
    };
    if (mode === 'log-in') logIn.mutate({ email, password }, { onSuccess });
    else {
      signUp.mutate(
        { name: text(form, 'name'), email, password, locale, ...(invite ? { invite } : {}) },
        { onSuccess },
      );
    }
  }

  // Keep ?next= when switching between the two pages.
  const otherQuery = asked ? { next } : {};

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <main className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-start justify-between">
          <Logo className="h-10 w-10" />
          <LanguageSwitch
            onPick={() => {
              picked.current = true;
            }}
          />
        </div>
        <h1 className="text-xl font-semibold text-slate-900">
          {mode === 'log-in' ? t('logInHeading', { app: APP_NAME }) : t('signUpHeading')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {mode === 'log-in' ? t('logInIntro') : t('signUpIntro')}
        </p>
        {mode === 'sign-up' && signupState.data === 'INVITED' && (
          <p className="mt-3 rounded-md bg-brand-50 p-3 text-sm text-slate-800">{t('invited')}</p>
        )}

        {step ? (
          <CodeStep
            step={step}
            onDone={finish}
            onBack={() => {
              setStep(null);
            }}
          />
        ) : blocked ? (
          <p role="status" className="mt-6 rounded-md bg-slate-100 p-3 text-sm text-slate-800">
            {t(blocked)}
          </p>
        ) : (
          <form
            onSubmit={onSubmit}
            className="mt-6 space-y-4"
            aria-label={mode === 'log-in' ? t('logInTitle') : t('signUpTitle')}
          >
            {google && !active.isError && (
              <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
                {errors.has(google) ? errors(google) : errors('GOOGLE_FAILED')}
              </p>
            )}
            {active.isError && (
              <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
                {errorText(active.error)}
              </p>
            )}
            <GoogleButton invite={invite} signUp={mode === 'sign-up'} />
            <p className="flex items-center gap-3 text-xs text-slate-500">
              <span className="h-px flex-1 bg-slate-200" />
              {t('orEmail')}
              <span className="h-px flex-1 bg-slate-200" />
            </p>
            {mode === 'sign-up' && (
              <label htmlFor={`${id}-name`} className="block text-sm font-medium text-slate-700">
                {t('name')}
                <input
                  id={`${id}-name`}
                  name="name"
                  required
                  maxLength={80}
                  autoComplete="name"
                  className={field}
                />
              </label>
            )}
            <label htmlFor={`${id}-email`} className="block text-sm font-medium text-slate-700">
              {t('email')}
              <input
                id={`${id}-email`}
                name="email"
                type="email"
                required
                autoComplete="email"
                className={field}
              />
            </label>
            <label htmlFor={`${id}-password`} className="block text-sm font-medium text-slate-700">
              {t('password')}
              <input
                id={`${id}-password`}
                name="password"
                type="password"
                required
                minLength={mode === 'sign-up' ? 8 : undefined}
                autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
                className={field}
              />
              {mode === 'sign-up' && (
                <span className="mt-1 block text-xs font-normal text-slate-600">
                  {t('passwordHint')}
                </span>
              )}
            </label>
            <button
              type="submit"
              disabled={active.isPending}
              className="w-full rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {mode === 'log-in'
                ? t(logIn.isPending ? 'loggingIn' : 'logIn')
                : t(signUp.isPending ? 'creatingAccount' : 'createAccount')}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          {mode === 'log-in' ? t('newHere') : t('haveAccount')}{' '}
          <Link
            href={{ pathname: mode === 'log-in' ? '/signup' : '/login', query: otherQuery }}
            className="font-medium text-brand-700 hover:underline"
          >
            {mode === 'log-in' ? t('createAnAccount') : t('logIn')}
          </Link>
        </p>
        <LegalLinks className="mt-8 text-center" />
      </main>
    </div>
  );
}
